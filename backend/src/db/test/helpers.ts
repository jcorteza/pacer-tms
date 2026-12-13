import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from '../schema.js';
import { testDatabaseUrl } from './test-database-url.js';

const pool = new pg.Pool({ connectionString: testDatabaseUrl() });
export const db = drizzle({ client: pool });

/** Empty every app table (not drizzle's migration bookkeeping) between tests. */
export async function resetDatabase() {
  const { rows } = await pool.query<{ tablename: string }>(
    `SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
  );
  const tables = rows.map((r) => `"${r.tablename}"`).join(', ');
  await pool.query(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);
}

export const closeDatabase = () => pool.end();

type SqlState = '22001' | '23502' | '23503' | '23505' | '23514';

/**
 * Asserts a query is rejected by Postgres with the given SQLSTATE:
 * 22001 value too long, 23502 not-null, 23503 foreign key, 23505 unique, 23514 check.
 */
export async function expectPgError(query: PromiseLike<unknown>, sqlState: SqlState) {
  const error = await Promise.resolve(query).then(
    () => undefined,
    (e: { code?: string; cause?: { code?: string } }) => e,
  );
  expect(error, 'expected the query to be rejected').toBeDefined();
  expect(error?.cause?.code ?? error?.code).toBe(sqlState);
}

// ---- Factories: the smallest valid row for each table, with overrides. ----

let counter = 0;
const next = () => ++counter;

export async function createUser(over: Partial<typeof schema.users.$inferInsert> = {}) {
  const [row] = await db
    .insert(schema.users)
    .values({
      firstName: 'Ada',
      lastName: 'Lovelace',
      title: 'Picker / packer',
      email: `user${next()}@larkspur.test`,
      passwordHash: 'hashed',
      roles: ['Warehouse'],
      ...over,
    })
    .returning();
  return row;
}

export async function createClient(over: Partial<typeof schema.clients.$inferInsert> = {}) {
  const [row] = await db
    .insert(schema.clients)
    .values({
      name: `Client ${next()}`,
      address: '1 Billing St',
      city: 'Reno',
      state: 'NV',
      zip: '89502',
      billingContact: { name: 'Bill', email: 'bill@c.test', phone: '555-0100' },
      shippingContact: { name: 'Ship', email: 'ship@c.test', phone: '555-0101' },
      ...over,
    })
    .returning();
  return row;
}

export async function createShippingAddress(clientId: string, over: Partial<typeof schema.shippingAddresses.$inferInsert> = {}) {
  const [row] = await db
    .insert(schema.shippingAddresses)
    .values({ clientId, address: '9 Dock Rd', city: 'Reno', state: 'NV', zip: '89501', ...over })
    .returning();
  return row;
}

export async function createItem(clientId: string, over: Partial<typeof schema.items.$inferInsert> = {}) {
  const [row] = await db
    .insert(schema.items)
    .values({
      clientId,
      sku: `SKU-${next()}`,
      stock: 10,
      name: 'Steel pipe',
      description: '10ft steel pipe',
      container: 'alone',
      weightLbs: '25.00',
      lengthIn: '120.00',
      widthIn: '4.00',
      heightIn: '4.00',
      cost: '40.00',
      ...over,
    })
    .returning();
  return row;
}

export async function createCarrier(over: Partial<typeof schema.carriers.$inferInsert> = {}) {
  const [row] = await db
    .insert(schema.carriers)
    .values({
      name: `Carrier ${next()}`,
      scac: 'ABCD',
      contactName: 'Casey',
      contactPhone: '555-0102',
      contactEmail: 'casey@carrier.test',
      fmcsaNumber: '1234567',
      fmcsaType: 'usdot',
      serviceLevels: ['Standard'],
      ...over,
    })
    .returning();
  return row;
}

/** An open order for the client, to one of their addresses (a new one unless `deliveryAddressId` says which). */
export async function createOrder(clientId: string, over: Partial<typeof schema.orders.$inferInsert> = {}) {
  const deliveryAddressId = over.deliveryAddressId ?? (await createShippingAddress(clientId)).id;
  const [row] = await db
    .insert(schema.orders)
    .values({
      clientId,
      deliveryAddressId,
      status: 'open',
      requestedDeliveryAt: new Date('2027-01-10T12:00:00Z'),
      ...over,
    })
    .returning();
  return row;
}

export async function createOrderItem(orderId: number, itemId: number, quantity = 1) {
  const [row] = await db.insert(schema.orderItems).values({ orderId, itemId, quantity }).returning();
  return row;
}

/** A pending shipment of the item for the order, to the order's own address. */
export async function createShipmentFor(
  order: { id: number; clientId: string; deliveryAddressId: string },
  itemId: number,
  over: Partial<typeof schema.shipments.$inferInsert> = {},
) {
  const [row] = await db
    .insert(schema.shipments)
    .values({
      orderId: order.id,
      clientId: order.clientId,
      itemId,
      itemCount: 10,
      deliveryAddressId: order.deliveryAddressId,
      container: 'pallet',
      mode: 'Road FTL',
      weight: '100.00',
      status: 'pending',
      ...over,
    })
    .returning();
  return row;
}

export async function createWarehouse(code = 'WH01', over: Partial<typeof schema.warehouseCodes.$inferInsert> = {}) {
  const managerId = over.managerId ?? (await createUser()).id;
  const [row] = await db
    .insert(schema.warehouseCodes)
    .values({
      code,
      name: `Site ${code}`,
      phone: '555-0103',
      address: '5 Depot Way',
      city: 'Reno',
      state: 'NV',
      zip: '89502',
      timezone: 'America/Los_Angeles',
      ...over,
      managerId,
    })
    .returning();
  return row;
}

export async function createBuilding(warehouseId: number, code = 'BA01') {
  const [row] = await db
    .insert(schema.buildingCodes)
    .values({ code, warehouseId, name: `Building ${code}`, type: 'storage' })
    .returning();
  return row;
}

/** A full chain (client → address → item → order) plus one shipment on it. */
export async function createShipment(over: Partial<typeof schema.shipments.$inferInsert> = {}) {
  const client = await createClient();
  const address = await createShippingAddress(client.id);
  const item = await createItem(client.id);
  const order = await createOrder(client.id);
  const [shipment] = await db
    .insert(schema.shipments)
    .values({
      orderId: order.id,
      clientId: client.id,
      itemId: item.id,
      itemCount: 2000,
      deliveryAddressId: address.id,
      container: 'pallet',
      mode: 'Road FTL',
      weight: '1500.00',
      status: 'pending',
      contents: '2000 units of steel pipe',
      ...over,
    })
    .returning();
  return { shipment, client, address, item, order };
}

/** An Early shift in Reno on Tue 17 Nov 2026. Pass the owner's `userId` and `warehouseId`. */
export async function createShift(over: Partial<typeof schema.shifts.$inferInsert> & { userId: string; warehouseId: number }) {
  const [row] = await db
    .insert(schema.shifts)
    .values({ preset: 'early', startsAt: new Date('2026-11-17T13:00:00Z'), endsAt: new Date('2026-11-17T21:00:00Z'), ...over })
    .returning();
  return row;
}

export async function createTimeOff(over: Partial<typeof schema.timeOff.$inferInsert> & { userId: string }) {
  const [row] = await db
    .insert(schema.timeOff)
    .values({ type: 'vacation', startDate: '2026-11-17', endDate: '2026-11-17', ...over })
    .returning();
  return row;
}

export async function createUserStatus(over: Partial<typeof schema.userStatuses.$inferInsert> & { userId: string }) {
  const [row] = await db
    .insert(schema.userStatuses)
    .values({ status: 'on_shift', ...over })
    .returning();
  return row;
}

/** A requested bill of lading unless told otherwise. Pass the owner its type needs: `carrierId` or `clientId`. */
export async function createDocument(over: Partial<typeof schema.documents.$inferInsert> = {}) {
  const [row] = await db
    .insert(schema.documents)
    .values({ type: 'bill of lading', status: 'requested', ...over })
    .returning();
  return row;
}

/** A drafted invoice to the order's client, due a month on. */
export async function createInvoiceFor(
  order: { id: number; clientId: string },
  over: Partial<typeof schema.invoices.$inferInsert> = {},
) {
  const [row] = await db
    .insert(schema.invoices)
    .values({
      clientId: order.clientId,
      orderId: order.id,
      number: `LF-2026-${String(next()).padStart(4, '0')}`,
      deadline: new Date('2027-01-31T12:00:00Z'),
      markupPercent: '20.00',
      amount: '1200.00',
      status: 'drafted',
      ...over,
    })
    .returning();
  return row;
}

/** An unprocessed invoice from the carrier. */
export async function createCarrierInvoice(carrierId: number, over: Partial<typeof schema.carrierInvoices.$inferInsert> = {}) {
  const [row] = await db
    .insert(schema.carrierInvoices)
    .values({
      receivedAt: new Date('2026-12-01T12:00:00Z'),
      deadline: new Date('2027-01-01T12:00:00Z'),
      carrierId,
      invoiceNumber: `INV-${next()}`,
      amount: '1000.00',
      status: 'unprocessed',
      ...over,
    })
    .returning();
  return row;
}
