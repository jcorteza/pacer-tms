import { eq } from 'drizzle-orm';
import type { Tx } from '../db.js';
import type { OrderStatus } from '../schema/orders.js';
import { carrierInvoices, carriers, orderItems, orders, shipmentHandoffs, shipmentStops, shipments } from '../schema.js';
import { addDays, addHours, daysAgo, daysAhead } from './dates.js';

type Row<T extends { $inferSelect: unknown }> = T['$inferSelect'];

const CARRIERS = [
  {
    name: 'Ridgeline Freight Lines', prefix: 'RFL', type: 'usdot', number: '2841107', levels: ['Standard', 'Expedited'],
    scac: 'RDGL', preferred: true, modes: ['Road FTL', 'Road LTL'], routes: ['Reno to Boise', 'Reno to Sacramento'],
    rate: '2.35', rateUnit: 'mile', minimumCharge: '480.00',
  },
  {
    name: 'Bluebird Logistics', prefix: 'BBL', type: 'mc', number: '613902', levels: ['Standard'],
    scac: 'BBLG', preferred: false, modes: ['Road LTL'], routes: ['West coast regional'],
    rate: '38.00', rateUnit: 'cwt', minimumCharge: '120.00',
  },
  {
    name: 'Northstar Haulage', prefix: 'NSH', type: 'usdot', number: '3150668', levels: ['Standard', 'White glove'],
    scac: 'NSTH', preferred: true, modes: ['Road FTL', 'Reefer', 'Drayage', 'Rail intermodal'], routes: ['Salt Lake City to Denver'],
    rate: '2.60', rateUnit: 'mile', minimumCharge: '450.00',
  },
  {
    name: 'Silverline Express', prefix: 'SLX', type: 'mc', number: '774215', levels: ['Expedited', 'Express'],
    scac: null, preferred: false, modes: ['Air'], routes: ['RNO to LAX', 'SLC to SEA'],
    rate: '1.85', rateUnit: 'kg', minimumCharge: '210.00',
  },
  {
    name: 'Basin Pacific Carriers', prefix: 'BPC', type: 'usdot', number: '1987342', levels: ['Standard', 'Deferred'],
    scac: 'BSPC', preferred: false, modes: ['Ocean FCL', 'Ocean LCL', 'Drayage'], routes: ['Long Beach to Busan'],
    rate: '3150.00', rateUnit: 'container', minimumCharge: null,
  },
  {
    name: 'Tumbleweed Transport', prefix: 'TWT', type: 'mc', number: '508831', levels: ['Standard', 'Same-day'],
    scac: 'TMBW', preferred: false, modes: ['Road FTL'], routes: [],
    rate: null, rateUnit: null, minimumCharge: null,
  },
] as const;

/**
 * 15 orders, two shipments each, except two open orders that haven't been planned yet. `age` is days since the order was created.
 * Closed/fulfilled orders are fully delivered; unsent shipments (pending, incoming)
 * haven't left, so no warehouse has scanned them.
 */
type ShipmentStatus = 'pending' | 'incoming' | 'in transit' | 'arrived' | 'delayed' | 'delivered' | 'flagged';
const ORDERS: { status: OrderStatus; age: number; shipments: ShipmentStatus[] }[] = [
  { status: 'closed', age: 55, shipments: ['delivered', 'delivered'] },
  { status: 'closed', age: 50, shipments: ['delivered', 'delivered'] },
  { status: 'closed', age: 46, shipments: ['delivered', 'delivered'] },
  { status: 'fulfilled', age: 30, shipments: ['delivered', 'delivered'] },
  { status: 'fulfilled', age: 27, shipments: ['delivered', 'delivered'] },
  { status: 'in progress', age: 20, shipments: ['in transit', 'in transit'] },
  { status: 'in progress', age: 18, shipments: ['in transit', 'in transit'] },
  { status: 'in progress', age: 16, shipments: ['in transit', 'arrived'] },
  { status: 'in progress', age: 14, shipments: ['arrived', 'delayed'] },
  { status: 'in progress', age: 12, shipments: ['arrived', 'delayed'] },
  { status: 'flagged', age: 8, shipments: ['in transit', 'delayed'] },
  { status: 'open', age: 6, shipments: ['pending', 'pending'] },
  { status: 'open', age: 4, shipments: [] },
  { status: 'open', age: 3, shipments: [] },
  { status: 'flagged', age: 10, shipments: ['incoming', 'flagged'] },
];

/**
 * Warehouse scans by shipment index (0-29). Sent shipments with no entry get exactly one scan;
 * 0 means the shipment went straight from pickup to dropoff.
 */
const SCANS: Record<number, number> = { 1: 3, 4: 2, 10: 3, 13: 2, 2: 0, 5: 0, 8: 0 };
const UNSENT: ShipmentStatus[] = ['pending', 'incoming'];

const FLAGGED_NOTES = ['Damaged pallet found at the port. Claim and re-ship needed.', 'Temperature alarm on the reefer. Contents need inspection.'];

/** A delivery moment: the day at a working hour in Pacific time (UTC-8 in the sample's winter), at the hour given. */
const deliveryAt = (date: Date, pacificHour: number) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), pacificHour + 8));

/** Places a route can stop at, with coordinates. */
const STOPS = [
  { label: 'Portland rail ramp', latitude: '45.515200', longitude: '-122.678400' },
  { label: 'Boise cross-dock', latitude: '43.615000', longitude: '-116.202300' },
  { label: 'Spokane yard', latitude: '47.658800', longitude: '-117.426000' },
  { label: 'Sacramento hub', latitude: '38.581600', longitude: '-121.494400' },
  { label: 'Salt Lake City terminal', latitude: '40.760800', longitude: '-111.891000' },
];

const DELIVERY_HOURS = [8, 9, 11, 13, 14, 16];

const CARRIER_INVOICE_STATUSES = ['unprocessed', 'blocked', 'flagged', 'validated', 'disputed', 'paid'] as const;

export async function seedLogistics(
  tx: Tx,
  now: Date,
  { clients, addresses, items }: Pick<Awaited<ReturnType<typeof import('./customers.js').seedCustomers>>, 'clients' | 'addresses' | 'items'>,
  warehouse: { warehouses: { id: number }[]; buildings: { id: number; warehouseId: number }[] },
  scanners: { id: string }[],
) {
  const insertedCarriers = await tx
    .insert(carriers)
    .values(
      CARRIERS.map((c) => ({
        name: c.name,
        contactName: 'Dispatch Desk',
        // Every other carrier has an accounting contact; the rest are written to through their dispatch desk.
        ...(CARRIERS.indexOf(c) % 2 === 0
          ? {
              accountingContactName: 'Accounts Payable',
              accountingContactEmail: `ap@${c.name.split(' ')[0].toLowerCase()}.test`,
              accountingContactPhone: '800-555-0199',
            }
          : {}),
        contactPhone: '800-555-0100',
        contactEmail: `dispatch@${c.name.split(' ')[0].toLowerCase()}.test`,
        fmcsaNumber: c.number,
        fmcsaType: c.type,
        serviceLevels: [...c.levels],
        scac: c.scac,
        preferred: c.preferred,
        modes: [...c.modes],
        routes: [...c.routes],
        rate: c.rate,
        rateUnit: c.rateUnit,
        minimumCharge: c.minimumCharge,
      })),
    )
    .returning();

  // Orders: three per client, round-robin.
  const orderRows = ORDERS.map((o, i) => {
    const createdAt = daysAgo(now, o.age);
    const client = clients[i % clients.length];
    return {
      // Every third order has no client reference. Only an open order can still be waiting for a dispatcher's estimate.
      clientReference: i % 3 === 2 ? null : `PO-2026-${1001 + i}`,
      createdAt,
      // Delivered orders were fulfilled on delivery.
      fulfilledAt: o.status === 'fulfilled' || o.status === 'closed' ? daysAgo(now, o.age - 6) : null,
      clientId: client.id,
      deliveryAddressId: addresses.find((a) => a.clientId === client.id)!.id,
      status: o.status,
      // Delivery times across the working day, so no two read alike.
      requestedDeliveryAt: deliveryAt(addDays(createdAt, 14), DELIVERY_HOURS[i % DELIVERY_HOURS.length]),
      estimatedDeliveryAt: o.status === 'open' && i % 2 === 1 ? null : deliveryAt(addDays(createdAt, 10), DELIVERY_HOURS[(i + 2) % DELIVERY_HOURS.length]),
      notes: o.status === 'flagged' ? FLAGGED_NOTES[i % FLAGGED_NOTES.length] : null,
    };
  });
  const insertedOrders = await tx.insert(orders).values(orderRows).returning();

  // Shipments: two per order.
  const shipmentPlans = ORDERS.flatMap((o, oi) =>
    o.shipments.map((status, n) => ({ order: insertedOrders[oi], age: o.age, status, index: oi * 2 + n })),
  );
  const shipmentRows = shipmentPlans.map(({ order, age, status, index }) => {
    const client = clients.find((c) => c.id === order.clientId)!;
    const clientItems = items.filter((i) => i.clientId === client.id);
    const item = clientItems[index % clientItems.length];
    const address = addresses.find((a) => a.id === order.deliveryAddressId)!;
    // A few packed units: pallets, cases, crates or single pieces.
    const itemCount = 1 + ((index * 7) % 5);
    const sent = !UNSENT.includes(status);
    const carrier = sent ? insertedCarriers[index % insertedCarriers.length] : null;
    // A carrier's first mode; before one is assigned, pallets go full truckload and the rest less than.
    const mode = carrier ? carrier.modes[0] : item.container === 'pallet' ? 'Road FTL' : 'Road LTL';
    const sentAt = sent ? daysAgo(now, age - 2) : null;
    const declaredValue = itemCount * Number(item.cost);
    const volumeCuFt = (itemCount * Number(item.lengthIn) * Number(item.widthIn) * Number(item.heightIn)) / 1728;
    return {
      orderId: order.id,
      clientId: client.id,
      createdAt: order.createdAt,
      itemId: item.id,
      itemCount,
      deliveryAddressId: address.id,
      container: item.container,
      mode: mode as (typeof shipments.$inferInsert)['mode'],
      pickupWarehouseId: warehouse.warehouses[index % warehouse.warehouses.length].id,
      weight: (itemCount * Number(item.weightLbs)).toFixed(2),
      volume: volumeCuFt.toFixed(2),
      status,
      contents: `${itemCount} x ${item.name}`,
      sentAt,
      deliveredAt: status === 'delivered' ? daysAgo(now, age - 6) : null,
      estimatedDeliveryAt: status === 'delayed' ? daysAgo(now, 2) : sent ? daysAhead(now, 2) : daysAhead(now, 7),
      carrierId: carrier?.id ?? null,
      carrierTrackingNumber: carrier ? `${CARRIERS[index % CARRIERS.length].prefix}${100000 + index * 7919}` : null,
      serviceLevel: carrier ? carrier.serviceLevels[0] : null,
      paymentTerms: 'net 30',
      declaredValue: declaredValue.toFixed(2),
      insuranceCoverage: index % 3 === 0 ? declaredValue.toFixed(2) : null,
    };
  });
  const insertedShipments = await tx.insert(shipments).values(shipmentRows).returning();
  await seedStops(tx, insertedShipments);

  await seedOrderItems(tx, insertedOrders, insertedShipments, items);
  const handoffs = await seedHandoffs(tx, insertedShipments, warehouse, scanners);
  const invoices = await seedCarrierInvoices(tx, insertedCarriers, insertedShipments);

  return { carriers: insertedCarriers, orders: insertedOrders, shipments: insertedShipments, handoffs, carrierInvoices: invoices };
}

/** Each order lists what its shipments carry. */
async function seedOrderItems(
  tx: Tx,
  insertedOrders: Row<typeof orders>[],
  insertedShipments: Row<typeof shipments>[],
  items: { id: number; clientId: string }[],
) {
  const rows = insertedOrders.flatMap((order, orderIndex) => {
    const lines = new Map<number, number>();
    for (const shipment of insertedShipments.filter((s) => s.orderId === order.id)) {
      lines.set(shipment.itemId, (lines.get(shipment.itemId) ?? 0) + shipment.itemCount);
    }
    // An order with no shipments yet still says what it is for.
    if (lines.size === 0) {
      const theirs = items.filter((item) => item.clientId === order.clientId);
      lines.set(theirs[orderIndex % theirs.length].id, 4);
      lines.set(theirs[(orderIndex + 1) % theirs.length].id, 2);
    }
    return [...lines].map(([itemId, quantity]) => ({ orderId: order.id, itemId, quantity }));
  });
  await tx.insert(orderItems).values(rows);
}

/** Shipments on their way follow a route of two stops. */
async function seedStops(tx: Tx, insertedShipments: Row<typeof shipments>[]) {
  const rows = insertedShipments.flatMap((shipment, index) =>
    shipment.sentAt ? [0, 1].map((n) => ({ shipmentId: shipment.id, position: n + 1, ...STOPS[(index + n) % STOPS.length] })) : [],
  );
  await tx.insert(shipmentStops).values(rows);
}

/** One row per warehouse scan: sent shipments get 1 scan unless SCANS says otherwise. */
async function seedHandoffs(
  tx: Tx,
  insertedShipments: Row<typeof shipments>[],
  { buildings }: { buildings: { id: number; warehouseId: number }[] },
  scanners: { id: string }[],
) {
  const rows = insertedShipments.flatMap((shipment, index) => {
    if (!shipment.sentAt) return [];
    return Array.from({ length: SCANS[index] ?? 1 }, (_, k) => {
      const building = buildings[(index + k) % buildings.length];
      return {
        shipmentId: shipment.id,
        warehouseId: building.warehouseId,
        buildingId: building.id,
        scannedBy: scanners[(index + k) % scanners.length].id,
        scannedAt: addHours(shipment.sentAt!, (k + 1) * 4),
      };
    });
  });
  return tx.insert(shipmentHandoffs).values(rows).returning();
}

/** Each delivered shipment is billed by its carrier; the invoice statuses cycle through all five. */
async function seedCarrierInvoices(tx: Tx, insertedCarriers: Row<typeof carriers>[], insertedShipments: Row<typeof shipments>[]) {
  const delivered = insertedShipments.filter((s) => s.status === 'delivered');
  const rows = delivered.map((s, i) => {
    const receivedAt = addDays(s.deliveredAt!, 3);
    return {
      receivedAt,
      deadline: addDays(receivedAt, 30),
      carrierId: s.carrierId!,
      invoiceNumber: `${CARRIERS[insertedCarriers.findIndex((c) => c.id === s.carrierId)].prefix}-${4100 + i}`,
      amount: (150 + i * 37.5).toFixed(2),
      status: CARRIER_INVOICE_STATUSES[i % CARRIER_INVOICE_STATUSES.length],
      // The demo has no files; a deployed company's invoice would point to the uploaded one.
      url: null,
    };
  });
  const inserted = await tx.insert(carrierInvoices).values(rows).returning();
  for (const [i, shipment] of delivered.entries()) {
    await tx.update(shipments).set({ carrierInvoiceId: inserted[i].id }).where(eq(shipments.id, shipment.id));
  }
  return inserted;
}
