import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, count, eq, ilike, inArray, isNull, ne, notInArray, or, type SQL, sql } from 'drizzle-orm';
import { TTL } from '../common/cache/policy.js';
import { cache } from '../common/cache/ttl-cache.js';
import { buildPage, pageWindow } from '../common/pagination.js';
import type { Db } from '../db/db.js';
import type { OrderStatus } from '../db/schema/orders.js';
import { clients, items, orderItems, orders, shipments, shippingAddresses, users } from '../db/schema.js';
import { StatusChangeLogService } from '../status-change-log/status-change-log.service.js';
import { ORDER_ESTIMATORS } from '../users/roles.js';
import type { NewOrder, OrderChanges, OrderListQuery } from './orders.schemas.js';

export const PAGE_SIZE = 10;
/** The group `CrudService` clears whenever an order is written, and clients, addresses and items too. */
const CACHE_GROUP = 'order';

const orderCode = sql<string>`'ORD-' || ${orders.id}`;
const destination = sql<{ id: string; nickname: string | null; address: string; city: string; state: string; zip: string }>`jsonb_build_object(
  'id', ${shippingAddresses.id}, 'nickname', ${shippingAddresses.nickname}, 'address', ${shippingAddresses.address},
  'city', ${shippingAddresses.city}, 'state', ${shippingAddresses.state}, 'zip', ${shippingAddresses.zip})`;

/** A search term with LIKE's own characters taken literally. */
const containing = (term: string) => `%${term.replace(/[\\%_]/g, '\\$&')}%`;

const FINISHED: OrderStatus[] = ['closed', 'fulfilled'];
/** Statuses that mean an order is being worked on again. */
const REOPENED: OrderStatus[] = ['open', 'in progress'];
const hasNoShipments = sql`not exists (select 1 from ${shipments} where ${shipments.orderId} = ${orders.id} and ${shipments.deletedAt} is null)`;

@Injectable()
export class OrdersService {
  constructor(
    @InjectDrizzle() private readonly db: Db,
    @Inject(StatusChangeLogService) private readonly auditLog: StatusChangeLogService,
  ) {}

  /**
   * A page of orders, from the earliest requested delivery to the latest, without the closed ones (those are for
   * analytics). Unfiltered pages are cached; the status and the shipments shipped of total never are, as they
   * change outside Pacer, so an order closed there is dropped from the page as it is read.
   */
  async listOrders(query: OrderListQuery) {
    const filtered = query.filter !== undefined || query.search !== undefined;
    const page = filtered
      ? await this.queryPage(query)
      : await cache.getOrLoad(CACHE_GROUP, `list:${query.page}`, TTL.reference, () => this.queryPage(query));
    const data = await this.addLiveFigures(page.data);
    return { ...page, data: data.filter((order) => order.status !== 'closed') };
  }

  /** The flagged orders, the earliest requested delivery first. Never cached: it follows status. */
  async listNeedingAttention() {
    return this.addLiveFigures(await this.selectOrders(eq(orders.status, 'flagged')));
  }

  /** One order in full: its details, items and shipments. The items are cached with it; the shipments are not. */
  async getOrder(id: number) {
    const core = await cache.getOrLoad(CACHE_GROUP, `one:${id}`, TTL.reference, async () => {
      const [row] = await this.selectOrders(eq(orders.id, id));
      return row && { ...row, items: await this.selectItems(id) };
    });
    if (!core) throw new NotFoundException();
    const [live] = await this.addLiveFigures([core]);
    return { ...live, shipments: await this.selectShipments(id) };
  }

  /** Adds an open order with its items, all or nothing. */
  async createOrder(userId: string, order: NewOrder) {
    const { items: lines, ...fields } = order;
    await this.requireClientsItems(order.clientId, lines.map((line) => line.itemId));
    const id = await this.db.transaction(async (tx) => {
      const [created] = await tx.insert(orders).values({ ...fields, status: 'open' }).returning({ id: orders.id });
      await tx.insert(orderItems).values(lines.map((line) => ({ ...line, orderId: created.id })));
      await this.auditLog.record(tx, { entityType: 'order', entityId: String(created.id), action: 'create', userId });
      return created.id;
    });
    // After the commit, so a read can't cache the list as it was.
    cache.clear(CACHE_GROUP);
    return this.getOrder(id);
  }

  /**
   * What to save for a change of status: the changes, plus when it was fulfilled. Going back to being worked
   * on from fulfilled takes a reason, which only the audit log keeps. Saving the status it already has changes nothing.
   */
  async applyStatusChange(id: number, changes: Omit<OrderChanges, 'reason'>, reason?: string): Promise<Record<string, unknown>> {
    if (!changes.status) return changes;
    const [current] = await this.db.select({ status: orders.status }).from(orders).where(eq(orders.id, id));
    if (!current || current.status === changes.status) return changes;

    const { status } = changes;
    if (current.status === 'fulfilled' && REOPENED.includes(status) && !reason) {
      throw new BadRequestException('A reason is needed to reopen a fulfilled order');
    }
    // Closing or flagging keeps the date it was fulfilled; going back to work clears it.
    return { ...changes, ...(status === 'fulfilled' ? { fulfilledAt: new Date() } : REOPENED.includes(status) && { fulfilledAt: null }) };
  }

  /** Throws unless the user's roles may set an order's estimated delivery. */
  async requireMayEstimate(userId: string) {
    const [user] = await this.db.select({ roles: users.roles }).from(users).where(eq(users.id, userId));
    if (!user?.roles.some((role) => ORDER_ESTIMATORS.includes(role))) {
      throw new ForbiddenException('Your role cannot set the estimated delivery');
    }
  }

  private async requireClientsItems(clientId: string, itemIds: number[]) {
    const theirs = await this.db
      .select({ id: items.id })
      .from(items)
      .where(and(eq(items.clientId, clientId), isNull(items.deletedAt), inArray(items.id, itemIds)));
    if (theirs.length !== itemIds.length) throw new BadRequestException("Every item must be one of the client's");
  }

  private selectOrders(where: SQL | undefined) {
    return this.db
      .select({
        id: orders.id,
        code: orderCode,
        clientId: orders.clientId,
        client: clients.name,
        clientReference: orders.clientReference,
        deliveryAddressId: orders.deliveryAddressId,
        destination,
        requestedDeliveryAt: orders.requestedDeliveryAt,
        estimatedDeliveryAt: orders.estimatedDeliveryAt,
        fulfilledAt: orders.fulfilledAt,
        notes: orders.notes,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .innerJoin(clients, eq(orders.clientId, clients.id))
      .innerJoin(shippingAddresses, eq(orders.deliveryAddressId, shippingAddresses.id))
      .where(and(isNull(orders.deletedAt), where))
      .orderBy(asc(orders.requestedDeliveryAt), asc(orders.createdAt), asc(orders.id));
  }

  /** What the filter and the search ask for; empty when neither is given. */
  private whereFilters({ filter, search }: Partial<OrderListQuery>) {
    const words = search && containing(search);
    return and(
      ne(orders.status, 'closed'),
      filter === 'open' ? notInArray(orders.status, FINISHED) : undefined,
      filter === 'flagged' ? eq(orders.status, 'flagged') : undefined,
      filter === 'no plan' ? hasNoShipments : undefined,
      words
        ? or(
            ilike(orderCode, words),
            ilike(clients.name, words),
            ilike(shippingAddresses.nickname, words),
            ilike(shippingAddresses.address, words),
            ilike(shippingAddresses.city, words),
          )
        : undefined,
    );
  }

  private async queryPage({ page, ...filters }: OrderListQuery) {
    const where = this.whereFilters(filters);
    const { limit, offset } = pageWindow(page, PAGE_SIZE);
    const [data, [{ total }]] = await Promise.all([
      this.selectOrders(where).limit(limit).offset(offset),
      this.db
        .select({ total: count() })
        .from(orders)
        .innerJoin(clients, eq(orders.clientId, clients.id))
        .innerJoin(shippingAddresses, eq(orders.deliveryAddressId, shippingAddresses.id))
        .where(and(isNull(orders.deletedAt), where)),
    ]);
    return buildPage(data, { total, page, pageSize: PAGE_SIZE });
  }

  /** Each order with its status and shipments shipped of total, as they are now. */
  private async addLiveFigures<T extends { id: number }>(rows: T[]) {
    if (rows.length === 0) return [];
    const ids = rows.map((row) => row.id);
    const [statuses, totals] = await Promise.all([
      this.db.select({ id: orders.id, status: orders.status }).from(orders).where(inArray(orders.id, ids)),
      this.db
        .select({ orderId: shipments.orderId, total: count(), shipped: count(shipments.sentAt) })
        .from(shipments)
        .where(and(inArray(shipments.orderId, ids), isNull(shipments.deletedAt)))
        .groupBy(shipments.orderId),
    ]);
    return rows.map((row) => {
      const figures = totals.find((t) => t.orderId === row.id);
      return {
        ...row,
        status: statuses.find((s) => s.id === row.id)!.status,
        shipmentsShipped: figures?.shipped ?? 0,
        shipmentsTotal: figures?.total ?? 0,
      };
    });
  }

  /** Each line's weight is its quantity times the item's weight, worked out here and not stored. */
  private selectItems(orderId: number) {
    return this.db
      .select({
        itemId: items.id,
        sku: items.sku,
        name: items.name,
        quantity: orderItems.quantity,
        weightLbs: sql<string>`(${orderItems.quantity} * ${items.weightLbs})::numeric(12, 2)::text`,
      })
      .from(orderItems)
      .innerJoin(items, eq(orderItems.itemId, items.id))
      .where(eq(orderItems.orderId, orderId))
      .orderBy(asc(items.id));
  }

  private async selectShipments(orderId: number) {
    const rows = await this.db
      .select({ id: shipments.id, name: items.name, quantity: shipments.itemCount, status: shipments.status })
      .from(shipments)
      .innerJoin(items, eq(shipments.itemId, items.id))
      .where(and(eq(shipments.orderId, orderId), isNull(shipments.deletedAt)))
      .orderBy(asc(shipments.id));
    return rows.map((row) => ({ ...row, number: `ORD-${orderId}-${row.id}` }));
  }
}
