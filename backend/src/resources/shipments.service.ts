import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, count, eq, inArray, isNull, notInArray, sql } from 'drizzle-orm';
import { TTL } from '../common/cache/policy.js';
import { cache } from '../common/cache/ttl-cache.js';
import type { CrudConfig, SoftDeletable } from '../common/crud/crud.config.js';
import { CrudService } from '../common/crud/crud.service.js';
import { buildPage, pageWindow } from '../common/pagination.js';
import type { Db, Tx } from '../db/db.js';
import {
  buildingCodes,
  carrierInvoices,
  carriers,
  clients,
  itemLocations,
  items,
  orderItems,
  orders,
  shipmentStops,
  shipments,
  shippingAddresses,
  users,
  warehouseCodes,
} from '../db/schema.js';
import { StatusChangeLogService } from '../status-change-log/status-change-log.service.js';
import { type Role, SHIPMENT_INVOICE_LINKERS, SHIPMENT_PLANNERS } from '../users/roles.js';
import type { NewShipment, PlannedLine, RouteStops, ShipmentChanges, ShipmentCountsQuery, ShipmentListQuery, ShipmentPlan } from './shipments.schemas.js';

export const PAGE_SIZE = 10;
/** The group `CrudService` clears whenever a shipment is written, and clients, carriers, addresses, items, warehouses and invoices too. */
const CACHE_GROUP = 'shipment';

/** What `CrudService` needs for the writes it does for shipments: the update and the delete with a reason. */
// An invoice's carrier cost, and a carrier invoice's list of shipments, follow the shipments.
export const SHIPMENTS: CrudConfig = {
  entityType: 'shipment',
  table: shipments as SoftDeletable,
  pageSize: PAGE_SIZE,
  alsoClears: ['invoice', 'carrier-invoice'],
};

const shipmentCode = sql<string>`'ORD-' || ${shipments.orderId} || '-' || ${shipments.id}`;
const orderCode = sql<string>`'ORD-' || ${shipments.orderId}`;
const FINISHED = ['closed', 'fulfilled'] as const;

/** A joined place as the page words it, or null when there is none. */
const placeOrNull = <T>(key: unknown, object: ReturnType<typeof sql>) => sql<T | null>`case when ${key} is null then null else ${object} end`;
const hasAny = (roles: readonly Role[], allowed: readonly Role[]) => roles.some((role) => allowed.includes(role));

/** The weight of a number of packed units, to the cent. */
const weightOf = (count: number, unitWeight: string) => ((Math.round(Number(unitWeight) * 100) * count) / 100).toFixed(2);

@Injectable()
export class ShipmentsService {
  constructor(
    @InjectDrizzle() private readonly db: Db,
    @Inject(CrudService) private readonly crud: CrudService,
    @Inject(StatusChangeLogService) private readonly auditLog: StatusChangeLogService,
  ) {}

  /**
   * A page of shipments, the earliest estimated delivery first and those without one last. Unfiltered pages are
   * cached; the status never is, as it changes outside Pacer, so it is read as it is now.
   */
  async list(query: ShipmentListQuery) {
    const filtered = query.status !== undefined || query.mode !== undefined;
    const page = filtered
      ? await this.queryPage(query)
      : await cache.getOrLoad(CACHE_GROUP, `list:${query.page}`, TTL.reference, () => this.queryPage(query));
    return { ...page, data: await this.withLiveStatus(page.data) };
  }

  private async queryPage({ page, status, mode }: ShipmentListQuery) {
    const where = and(isNull(shipments.deletedAt), status ? eq(shipments.status, status) : undefined, mode ? eq(shipments.mode, mode) : undefined);
    const { limit, offset } = pageWindow(page, PAGE_SIZE);
    const [data, [{ total }]] = await Promise.all([
      this.selectRows(where).limit(limit).offset(offset),
      this.db.select({ total: count() }).from(shipments).where(where),
    ]);
    return buildPage(data, { total, page, pageSize: PAGE_SIZE });
  }

  /** How many are delayed and how many flagged, for the mode asked for. */
  async counts({ mode }: ShipmentCountsQuery) {
    const [row] = await this.db
      .select({
        delayed: sql<number>`(count(*) filter (where ${shipments.status} = 'delayed'))::int`,
        flagged: sql<number>`(count(*) filter (where ${shipments.status} = 'flagged'))::int`,
      })
      .from(shipments)
      .where(and(isNull(shipments.deletedAt), mode ? eq(shipments.mode, mode) : undefined));
    return row;
  }

  /** One shipment in full, cached with its status read as it is now. */
  async get(id: number) {
    const core = await cache.getOrLoad(CACHE_GROUP, `one:${id}`, TTL.reference, () => this.loadOne(id));
    if (!core) throw new NotFoundException();
    const [live] = await this.withLiveStatus([core]);
    return live;
  }

  /** The shipment's client, route and carrier invoice, and the invoices its carrier could be linked to. */
  private async loadOne(id: number) {
    const [row] = await this.selectRows(and(isNull(shipments.deletedAt), eq(shipments.id, id)));
    if (!row) return undefined;
    const [{ client }] = await this.db
      .select({ client: clients.name })
      .from(shipments)
      .innerJoin(clients, eq(shipments.clientId, clients.id))
      .where(eq(shipments.id, id));
    const stops = await this.db
      .select({ position: shipmentStops.position, label: shipmentStops.label, latitude: shipmentStops.latitude, longitude: shipmentStops.longitude })
      .from(shipmentStops)
      .where(eq(shipmentStops.shipmentId, id))
      .orderBy(asc(shipmentStops.position));
    const invoiceOptions = row.carrier
      ? await this.db
          .select({ id: carrierInvoices.id, invoiceNumber: carrierInvoices.invoiceNumber })
          .from(carrierInvoices)
          .where(and(eq(carrierInvoices.carrierId, row.carrier.id), isNull(carrierInvoices.deletedAt)))
          .orderBy(asc(carrierInvoices.id))
      : [];
    return {
      ...row,
      client,
      stops: stops.map((stop) => ({ ...stop, latitude: Number(stop.latitude), longitude: Number(stop.longitude) })),
      carrierInvoice: invoiceOptions.find((invoice) => invoice.id === row.carrierInvoiceId) ?? null,
      invoiceOptions,
    };
  }

  /** The orders with items still to be shipped, earliest requested delivery first, with how much of each is left. */
  async unplanned() {
    const open = await this.db
      .select({
        orderId: orders.id,
        code: sql<string>`'ORD-' || ${orders.id}`,
        client: clients.name,
        destination: sql<object>`jsonb_build_object('id', ${shippingAddresses.id}, 'nickname', ${shippingAddresses.nickname}, 'address', ${shippingAddresses.address},
          'city', ${shippingAddresses.city}, 'state', ${shippingAddresses.state}, 'zip', ${shippingAddresses.zip})`,
        requestedDeliveryAt: orders.requestedDeliveryAt,
      })
      .from(orders)
      .innerJoin(clients, eq(orders.clientId, clients.id))
      .innerJoin(shippingAddresses, eq(orders.deliveryAddressId, shippingAddresses.id))
      .where(and(isNull(orders.deletedAt), notInArray(orders.status, [...FINISHED])))
      .orderBy(asc(orders.requestedDeliveryAt), asc(orders.id));
    if (open.length === 0) return [];

    const ids = open.map((order) => order.orderId);
    const lines = await this.db
      .select({
        orderId: orderItems.orderId,
        itemId: items.id,
        sku: items.sku,
        name: items.name,
        description: items.description,
        container: items.container,
        ordered: orderItems.quantity,
        unitWeight: items.weightLbs,
        // Where the item is stored now, which is where its route starts.
        location: placeOrNull<{ code: string; building: object; warehouse: object }>(
          itemLocations.id,
          sql`jsonb_build_object('code', ${itemLocations.code},
            'building', jsonb_build_object('id', ${buildingCodes.id}, 'code', ${buildingCodes.code}, 'name', ${buildingCodes.name}),
            'warehouse', jsonb_build_object('id', ${warehouseCodes.id}, 'code', ${warehouseCodes.code}, 'name', ${warehouseCodes.name}))`,
        ),
      })
      .from(orderItems)
      .innerJoin(items, eq(orderItems.itemId, items.id))
      .leftJoin(itemLocations, and(eq(itemLocations.itemId, items.id), isNull(itemLocations.deletedAt)))
      .leftJoin(buildingCodes, eq(itemLocations.buildingId, buildingCodes.id))
      .leftJoin(warehouseCodes, eq(buildingCodes.warehouseId, warehouseCodes.id))
      .where(inArray(orderItems.orderId, ids))
      .orderBy(asc(items.id));
    const plannedRows = await this.db
      .select({ orderId: shipments.orderId, itemId: shipments.itemId, planned: sql<number>`sum(${shipments.itemCount})::int` })
      .from(shipments)
      .where(and(inArray(shipments.orderId, ids), isNull(shipments.deletedAt)))
      .groupBy(shipments.orderId, shipments.itemId);

    return open
      .map((order) => ({
        ...order,
        lines: lines
          .filter((line) => line.orderId === order.orderId)
          .map(({ orderId, unitWeight, ...line }) => {
            const planned = plannedRows.find((row) => row.orderId === orderId && row.itemId === line.itemId)?.planned ?? 0;
            const remaining = line.ordered - planned;
            return { ...line, planned, remaining, weight: weightOf(Math.max(remaining, 0), unitWeight) };
          })
          .filter((line) => line.remaining > 0),
      }))
      .filter((order) => order.lines.length > 0);
  }

  /** Plans all of an order's remaining items into shipments, or none. */
  async plan(userId: string, { orderId, shipments: lines }: ShipmentPlan) {
    const ids = await this.db.transaction(async (tx) => {
      const remaining = await this.remainingOf(tx, orderId);
      const totals = new Map<number, number>();
      for (const line of lines) totals.set(line.itemId, (totals.get(line.itemId) ?? 0) + line.itemCount);

      for (const itemId of totals.keys()) {
        if (!remaining.get(itemId)?.remaining) throw new BadRequestException('Every item must still be waiting to be shipped on this order');
      }
      for (const [itemId, left] of remaining) {
        if (left.remaining > 0 && totals.get(itemId) !== left.remaining) {
          throw new BadRequestException(`The counts for item ${itemId} must add up to ${left.remaining}`);
        }
      }
      return this.insertShipments(tx, userId, orderId, lines, remaining);
    });
    // After the commit, so a read can't cache the lists as they were.
    cache.clear(CACHE_GROUP);
    return this.selectRows(inArray(shipments.id, ids));
  }

  /** Adds one shipment of an order's item, up to what is left to ship. */
  async createOne(userId: string, { orderId, ...line }: NewShipment) {
    const [id] = await this.db.transaction(async (tx) => {
      const remaining = await this.remainingOf(tx, orderId);
      const left = remaining.get(line.itemId);
      if (!left) throw new BadRequestException('That item is not on the order');
      if (line.itemCount > left.remaining) throw new BadRequestException(`Only ${left.remaining} are left to ship`);
      return this.insertShipments(tx, userId, orderId, [line], remaining);
    });
    cache.clear(CACHE_GROUP);
    return this.get(id);
  }

  /**
   * Changes a shipment. Planners change everything but the carrier invoice, which only accounting links, and nothing
   * else. A carrier must offer the shipment's mode, and its invoice must be that carrier's, so changing the carrier
   * drops the link.
   */
  async update(userId: string, id: number, { reason, ...changes }: ShipmentChanges) {
    const roles = await this.rolesOf(userId);
    if ('carrierInvoiceId' in changes) {
      if (!hasAny(roles, SHIPMENT_INVOICE_LINKERS) || Object.keys(changes).length > 1) throw new ForbiddenException('Your role cannot make this change');
    } else if (!hasAny(roles, SHIPMENT_PLANNERS)) {
      throw new ForbiddenException('Your role cannot change shipments');
    }

    const [current] = await this.db
      .select({ status: shipments.status, mode: shipments.mode, carrierId: shipments.carrierId, carrierInvoiceId: shipments.carrierInvoiceId })
      .from(shipments)
      .where(and(eq(shipments.id, id), isNull(shipments.deletedAt)));
    if (!current) throw new NotFoundException();

    if (changes.status && changes.status !== current.status && current.status === 'delivered' && !reason) {
      throw new BadRequestException('A reason is needed to take a delivered shipment back to being active');
    }

    const values: Record<string, unknown> = { ...changes };
    const carrierId = 'carrierId' in changes ? changes.carrierId : current.carrierId;
    const mode = changes.mode ?? current.mode;
    if (carrierId != null) {
      const [carrier] = await this.db.select({ modes: carriers.modes }).from(carriers).where(and(eq(carriers.id, carrierId), isNull(carriers.deletedAt)));
      if (!carrier) throw new BadRequestException('That carrier does not exist');
      if (!carrier.modes.includes(mode)) throw new BadRequestException(`That carrier does not offer ${mode}`);
    }
    if (changes.pickupWarehouseId != null) {
      const [warehouse] = await this.db.select({ id: warehouseCodes.id }).from(warehouseCodes).where(eq(warehouseCodes.id, changes.pickupWarehouseId));
      if (!warehouse) throw new BadRequestException('That warehouse does not exist');
    }
    if (changes.carrierInvoiceId != null) {
      if (carrierId == null) throw new BadRequestException('Assign a carrier before linking its invoice');
      const [invoice] = await this.db
        .select({ id: carrierInvoices.id })
        .from(carrierInvoices)
        .where(and(eq(carrierInvoices.id, changes.carrierInvoiceId), eq(carrierInvoices.carrierId, carrierId), isNull(carrierInvoices.deletedAt)));
      if (!invoice) throw new BadRequestException("That is not one of the shipment's carrier's invoices");
    }
    if ('carrierId' in changes && changes.carrierId !== current.carrierId) values.carrierInvoiceId = null;

    await this.crud.update(SHIPMENTS, userId, id, values, reason);
    return this.get(id);
  }

  /** Replaces the route with these stops, in order. */
  async setStops(userId: string, id: number, { stops }: RouteStops) {
    await this.db.transaction(async (tx) => {
      const [shipment] = await tx.select({ id: shipments.id }).from(shipments).where(and(eq(shipments.id, id), isNull(shipments.deletedAt)));
      if (!shipment) throw new NotFoundException();
      await tx.delete(shipmentStops).where(eq(shipmentStops.shipmentId, id));
      if (stops.length > 0) {
        await tx.insert(shipmentStops).values(
          stops.map((stop, n) => ({ shipmentId: id, position: n + 1, label: stop.label, latitude: String(stop.latitude), longitude: String(stop.longitude) })),
        );
      }
      await this.auditLog.record(tx, { entityType: 'shipment', entityId: String(id), action: 'update', userId, description: 'Route changed' });
    });
    cache.clear(CACHE_GROUP);
    return this.get(id);
  }

  /** Each shipment with its status as it is now. */
  private async withLiveStatus<T extends { id: number }>(rows: T[]) {
    if (rows.length === 0) return [];
    const statuses = await this.db
      .select({ id: shipments.id, status: shipments.status })
      .from(shipments)
      .where(inArray(shipments.id, rows.map((row) => row.id)));
    return rows.map((row) => ({ ...row, status: statuses.find((s) => s.id === row.id)!.status }));
  }

  private selectRows(where: ReturnType<typeof and>) {
    return this.db
      .select({
        id: shipments.id,
        code: shipmentCode,
        orderId: shipments.orderId,
        orderCode,
        itemId: shipments.itemId,
        status: shipments.status,
        mode: shipments.mode,
        container: shipments.container,
        itemCount: shipments.itemCount,
        weight: shipments.weight,
        item: sql<{ id: number; sku: string; name: string; description: string | null }>`jsonb_build_object('id', ${items.id}, 'sku', ${items.sku}, 'name', ${items.name}, 'description', ${items.description})`,
        carrier: placeOrNull<{ id: number; name: string; contactName: string; contactPhone: string }>(
          carriers.id,
          sql`jsonb_build_object('id', ${carriers.id}, 'name', ${carriers.name}, 'contactName', ${carriers.contactName}, 'contactPhone', ${carriers.contactPhone})`,
        ),
        pickup: placeOrNull<{ id: number; code: string; name: string }>(
          warehouseCodes.id,
          sql`jsonb_build_object('id', ${warehouseCodes.id}, 'code', ${warehouseCodes.code}, 'name', ${warehouseCodes.name})`,
        ),
        destination: sql<{ id: string; nickname: string | null; address: string; city: string; state: string; zip: string }>`jsonb_build_object(
          'id', ${shippingAddresses.id}, 'nickname', ${shippingAddresses.nickname}, 'address', ${shippingAddresses.address},
          'city', ${shippingAddresses.city}, 'state', ${shippingAddresses.state}, 'zip', ${shippingAddresses.zip})`,
        estimatedDeliveryAt: shipments.estimatedDeliveryAt,
        carrierInvoiceId: shipments.carrierInvoiceId,
      })
      .from(shipments)
      .innerJoin(items, eq(shipments.itemId, items.id))
      .innerJoin(shippingAddresses, eq(shipments.deliveryAddressId, shippingAddresses.id))
      .leftJoin(carriers, eq(shipments.carrierId, carriers.id))
      .leftJoin(warehouseCodes, eq(shipments.pickupWarehouseId, warehouseCodes.id))
      .where(where)
      .orderBy(sql`${shipments.estimatedDeliveryAt} asc nulls last`, asc(shipments.id));
  }

  /** What is still to ship of each of an order's items. Throws unless the order exists and is still being worked on. */
  private async remainingOf(tx: Tx, orderId: number) {
    const [order] = await tx
      .select({ status: orders.status })
      .from(orders)
      .where(and(eq(orders.id, orderId), isNull(orders.deletedAt)));
    if (!order) throw new NotFoundException('That order does not exist');
    if (order.status === 'closed' || order.status === 'fulfilled') throw new BadRequestException('That order is finished');

    const lines = await tx
      .select({ itemId: orderItems.itemId, ordered: orderItems.quantity })
      .from(orderItems)
      .where(eq(orderItems.orderId, orderId));
    const planned = await tx
      .select({ itemId: shipments.itemId, planned: sql<number>`sum(${shipments.itemCount})::int` })
      .from(shipments)
      .where(and(eq(shipments.orderId, orderId), isNull(shipments.deletedAt)))
      .groupBy(shipments.itemId);
    return new Map(lines.map((line) => [line.itemId, { remaining: line.ordered - (planned.find((p) => p.itemId === line.itemId)?.planned ?? 0) }]));
  }

  private async insertShipments(tx: Tx, userId: string, orderId: number, lines: PlannedLine[], remaining: Map<number, unknown>) {
    const [order] = await tx
      .select({ clientId: orders.clientId, deliveryAddressId: orders.deliveryAddressId })
      .from(orders)
      .where(eq(orders.id, orderId));
    const itemIds = [...new Set(lines.map((line) => line.itemId))].filter((id) => remaining.has(id));
    const details = await tx.select({ id: items.id, container: items.container, weightLbs: items.weightLbs }).from(items).where(inArray(items.id, itemIds));

    const created = await tx
      .insert(shipments)
      .values(
        lines.map((line) => {
          const item = details.find((candidate) => candidate.id === line.itemId)!;
          return {
            orderId,
            clientId: order.clientId,
            deliveryAddressId: order.deliveryAddressId,
            itemId: line.itemId,
            itemCount: line.itemCount,
            mode: line.mode,
            container: item.container,
            weight: weightOf(line.itemCount, item.weightLbs),
            status: 'pending' as const,
          };
        }),
      )
      .returning({ id: shipments.id });
    for (const { id } of created) await this.auditLog.record(tx, { entityType: 'shipment', entityId: String(id), action: 'create', userId });
    return created.map((row) => row.id);
  }

  private async rolesOf(userId: string) {
    const [user] = await this.db.select({ roles: users.roles }).from(users).where(eq(users.id, userId));
    return user?.roles ?? [];
  }
}
