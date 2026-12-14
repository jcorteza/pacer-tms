/** What shipments add to the generic resource routes (see resources.e2e-spec.ts for those and who may use them). */
import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { carrierInvoices, itemLocations, shipments, statusChangeLog } from '../src/db/schema.js';
import {
  closeDatabase,
  createCarrier,
  createClient,
  createItem,
  createOrder,
  createOrderItem,
  createShipmentFor,
  createBuilding,
  createShippingAddress,
  createWarehouse,
  db,
  resetDatabase,
} from '../src/db/test/helpers.js';
import { ROLES, type Role } from '../src/users/roles.js';
import { apiClient, createTestApp, signedIn } from './support/app.js';

let app: INestApplication;
const api = () => apiClient(app);

beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
  await closeDatabase();
});
beforeEach(async () => {
  // Only the clock is faked, so cached entries can be aged.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-17T20:00:00.000Z'));
  await resetDatabase();
});
afterEach(() => vi.useRealTimers());

/** The rules under test, written out here so the spec states them independently. */
const PLANNERS: Role[] = ['Operations Management', 'Dispatcher'];
const ACCOUNTING: Role[] = ['Accounting Operations', 'Accounting Management'];

const as = async (role: Role = 'Dispatcher') => (await signedIn({ roles: [role] })).header;
const get = async (path: string, role: Role = 'Warehouse') => api().get(path).set(await as(role));
const day = (n: number, hour = 12) => new Date(Date.UTC(2026, 10, n, hour));

/** An order of 24 oak tables (alone, 13 lb each) and 10 pallets of bottles (485 lb each) for one client. */
async function scene() {
  const client = await createClient({ name: 'Maple & Birch Retail' });
  const address = await createShippingAddress(client.id, { nickname: 'Store 14', address: '1180 Alder St', city: 'Portland', state: 'OR', zip: '97205' });
  const tables = await createItem(client.id, { sku: 'MHG-2210', name: 'Oak side table', description: 'Solid oak side table, flat-pack', container: 'alone', weightLbs: '13.00' });
  const bottles = await createItem(client.id, { sku: 'MHG-3001', name: 'Insulated bottles', description: '400 bottles', container: 'pallet', weightLbs: '485.00' });
  const order = await createOrder(client.id, { deliveryAddressId: address.id, requestedDeliveryAt: day(19) });
  await createOrderItem(order.id, tables.id, 24);
  await createOrderItem(order.id, bottles.id, 10);
  return { client, address, tables, bottles, order };
}

describe('listed shipments', () => {
  it('gives each shipment its number, order, item, container, count, weight, mode, carrier, pickup, destination and status', async () => {
    const { order, tables, address } = await scene();
    const carrier = await createCarrier({ name: 'Redline Carriers', contactName: 'Marcus Hale', contactPhone: '503 555 0188', modes: ['Road FTL'] });
    const warehouse = await createWarehouse('WH01');
    const shipment = await createShipmentFor(order, tables.id, {
      itemCount: 24, container: 'alone', weight: '312.00', mode: 'Road FTL', status: 'in transit',
      carrierId: carrier.id, pickupWarehouseId: warehouse.id, estimatedDeliveryAt: day(18, 17),
    });

    const [row] = (await get('/shipments')).body.data;

    expect(row).toMatchObject({
      id: shipment.id,
      code: `ORD-${order.id}-${shipment.id}`,
      orderId: order.id,
      orderCode: `ORD-${order.id}`,
      status: 'in transit',
      mode: 'Road FTL',
      container: 'alone',
      itemCount: 24,
      weight: '312.00',
      item: { id: tables.id, sku: 'MHG-2210', name: 'Oak side table', description: 'Solid oak side table, flat-pack' },
      carrier: { id: carrier.id, name: 'Redline Carriers', contactName: 'Marcus Hale', contactPhone: '503 555 0188' },
      pickup: { id: warehouse.id, code: 'WH01' },
      destination: { id: address.id, nickname: 'Store 14', city: 'Portland' },
      estimatedDeliveryAt: day(18, 17).toISOString(),
    });
  });

  it('gives no carrier or pickup as null', async () => {
    const { order, tables } = await scene();
    await createShipmentFor(order, tables.id);

    expect((await get('/shipments')).body.data[0]).toMatchObject({ carrier: null, pickup: null, estimatedDeliveryAt: null });
  });

  it('is open to every role', async () => {
    const { order, tables } = await scene();
    await createShipmentFor(order, tables.id);

    for (const role of ROLES) expect((await get('/shipments', role)).status).toBe(200);
  });

  it('lists the shipments with the earliest estimated delivery first, ten to a page, with the total', async () => {
    const { order, tables } = await scene();
    const ids: number[] = [];
    // Added latest first, so neither the order they were added in nor their numbers give the order.
    for (let n = 11; n >= 1; n--) ids.push((await createShipmentFor(order, tables.id, { itemCount: 1, estimatedDeliveryAt: day(n) })).id);

    const first = (await get('/shipments')).body;
    const second = (await get('/shipments?page=2')).body;

    expect(first).toMatchObject({ page: 1, pageSize: 10, total: 11, totalPages: 2 });
    expect(first.data[0].id).toBe(ids[10]);
    expect(second.data.map((row: { id: number }) => row.id)).toEqual([ids[0]]);
  });

  it('puts shipments without an estimate last, and leaves out deleted ones', async () => {
    const { order, tables } = await scene();
    const none = await createShipmentFor(order, tables.id, { itemCount: 1 });
    const soon = await createShipmentFor(order, tables.id, { itemCount: 1, estimatedDeliveryAt: day(12) });
    await createShipmentFor(order, tables.id, { itemCount: 1, deletedAt: new Date() });

    expect((await get('/shipments')).body.data.map((row: { id: number }) => row.id)).toEqual([soon.id, none.id]);
  });

  it('filters by status, by mode, and by both', async () => {
    const { order, tables } = await scene();
    const a = await createShipmentFor(order, tables.id, { itemCount: 1, status: 'delayed', mode: 'Rail intermodal' });
    const b = await createShipmentFor(order, tables.id, { itemCount: 1, status: 'delayed', mode: 'Road FTL' });
    const c = await createShipmentFor(order, tables.id, { itemCount: 1, status: 'in transit', mode: 'Road FTL' });
    const ids = async (query: string) => (await get(`/shipments?${query}`)).body.data.map((row: { id: number }) => row.id).sort();

    expect(await ids('status=delayed')).toEqual([a.id, b.id]);
    expect(await ids('mode=Road FTL')).toEqual([b.id, c.id]);
    expect(await ids('status=delayed&mode=Road FTL')).toEqual([b.id]);
  });

  it.each(['status=lost', 'mode=Teleport', 'page=0'])('refuses the query %s with 400', async (query) => {
    await get(`/shipments?${query}`).then((res) => expect(res.status).toBe(400));
  });

  it('counts the delayed and flagged shipments, following the mode filter but not the status', async () => {
    const { order, tables } = await scene();
    for (const [status, mode] of [['delayed', 'Road FTL'], ['delayed', 'Air'], ['flagged', 'Road FTL'], ['in transit', 'Road FTL'], ['delivered', 'Road FTL']] as const) {
      await createShipmentFor(order, tables.id, { itemCount: 1, status, mode });
    }
    await createShipmentFor(order, tables.id, { itemCount: 1, status: 'delayed', deletedAt: new Date() });

    expect((await get('/shipments/counts')).body).toEqual({ delayed: 2, flagged: 1 });
    expect((await get('/shipments/counts?mode=Road FTL')).body).toEqual({ delayed: 1, flagged: 1 });
  });
});

describe('a shipment in full', () => {
  it('adds its client, route stops in order, carrier invoice and details to the row', async () => {
    const { order, tables } = await scene();
    const carrier = await createCarrier({ name: 'Redline Carriers' });
    const [invoice] = await db
      .insert(carrierInvoices)
      .values({ receivedAt: day(15), deadline: day(30), carrierId: carrier.id, invoiceNumber: 'NL-88213', amount: '100.00', status: 'unprocessed', url: 'f' })
      .returning();
    const shipment = await createShipmentFor(order, tables.id, { carrierId: carrier.id, carrierInvoiceId: invoice.id });
    await api()
      .put(`/shipments/${shipment.id}/stops`)
      .set(await as())
      .send({ stops: [{ label: 'Portland rail ramp', latitude: 45.5152, longitude: -122.6784 }, { label: 'Spokane yard', latitude: 47.6588, longitude: -117.426 }] })
      .expect(200);

    const res = await get(`/shipments/${shipment.id}`);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({
      id: shipment.id,
      client: 'Maple & Birch Retail',
      carrierInvoice: { id: invoice.id, invoiceNumber: 'NL-88213' },
      invoiceOptions: [{ id: invoice.id, invoiceNumber: 'NL-88213' }],
    });
    expect(res.body.stops.map((stop: { label: string }) => stop.label)).toEqual(['Portland rail ramp', 'Spokane yard']);
  });

  it('is 404 for one that does not exist or was deleted', async () => {
    const { order, tables } = await scene();
    const gone = await createShipmentFor(order, tables.id, { deletedAt: new Date() });

    expect((await get('/shipments/999999')).status).toBe(404);
    expect((await get(`/shipments/${gone.id}`)).status).toBe(404);
  });
});

describe('orders awaiting a plan', () => {
  const awaiting = async () => (await get('/shipments/unplanned', 'Dispatcher')).body;

  it("lists an order's lines with how much of each is still unplanned, earliest requested delivery first", async () => {
    const { order, tables, bottles, client, address } = await scene();
    const later = await createOrder(client.id, { deliveryAddressId: address.id, requestedDeliveryAt: day(25) });
    await createOrderItem(later.id, tables.id, 3);
    await createShipmentFor(order, tables.id, { itemCount: 16 });

    const [first, second] = await awaiting();

    expect(first).toMatchObject({ orderId: order.id, code: `ORD-${order.id}`, client: 'Maple & Birch Retail', requestedDeliveryAt: day(19).toISOString() });
    expect(first.lines).toEqual([
      expect.objectContaining({ itemId: tables.id, sku: 'MHG-2210', description: 'Solid oak side table, flat-pack', container: 'alone', ordered: 24, planned: 16, remaining: 8, weight: '104.00' }),
      expect.objectContaining({ itemId: bottles.id, container: 'pallet', ordered: 10, planned: 0, remaining: 10, weight: '4850.00' }),
    ]);
    expect(second.orderId).toBe(later.id);
  });

  it('says where each item is now: its warehouse, building and location, or null when it has none', async () => {
    const { tables, bottles } = await scene();
    const warehouse = await createWarehouse('WH01', { name: 'Central DC' });
    const building = await createBuilding(warehouse.id, 'BA01');
    await db.insert(itemLocations).values({ code: 'LC01', buildingId: building.id, itemId: tables.id });

    const [order] = await awaiting();

    expect(order.lines.find((line: { itemId: number }) => line.itemId === tables.id).location).toEqual({
      code: 'LC01',
      building: { id: building.id, code: 'BA01', name: 'Building BA01' },
      warehouse: { id: warehouse.id, code: 'WH01', name: 'Central DC' },
    });
    expect(order.lines.find((line: { itemId: number }) => line.itemId === bottles.id).location).toBeNull();
  });

  it('leaves out an order that is fully planned, closed or fulfilled, or deleted', async () => {
    const { order, tables, bottles, client, address } = await scene();
    await createShipmentFor(order, tables.id, { itemCount: 24 });
    await createShipmentFor(order, bottles.id, { itemCount: 10 });
    for (const status of ['closed', 'fulfilled'] as const) {
      const done = await createOrder(client.id, { deliveryAddressId: address.id, status });
      await createOrderItem(done.id, tables.id, 1);
    }
    const deleted = await createOrder(client.id, { deliveryAddressId: address.id, deletedAt: new Date() });
    await createOrderItem(deleted.id, tables.id, 1);

    expect(await awaiting()).toEqual([]);
  });

  it('does not count a deleted shipment as planned', async () => {
    const { order, tables } = await scene();
    await createShipmentFor(order, tables.id, { itemCount: 24, deletedAt: new Date() });

    expect((await awaiting())[0].lines[0]).toMatchObject({ planned: 0, remaining: 24 });
  });

  it('is open to every role', async () => {
    for (const role of ROLES) expect((await get('/shipments/unplanned', role)).status).toBe(200);
  });
});

describe('planning shipments', () => {
  const plan = async (body: object, status: number, role: Role = 'Dispatcher') =>
    api().post('/shipments/plan').set(await as(role)).send(body).expect(status);
  const planned = async () => db.select().from(shipments);

  it('creates the shipments, taking client, destination, container and weight from the order and its items', async () => {
    const { order, tables, bottles, client, address } = await scene();

    const res = await plan({
      orderId: order.id,
      shipments: [
        { itemId: tables.id, itemCount: 16, mode: 'Road FTL' },
        { itemId: tables.id, itemCount: 8, mode: 'Road LTL' },
        { itemId: bottles.id, itemCount: 10, mode: 'Road FTL' },
      ],
    }, 201);

    expect(res.body).toHaveLength(3);
    expect(res.body[0]).toMatchObject({ code: `ORD-${order.id}-${res.body[0].id}`, status: 'pending', mode: 'Road FTL', container: 'alone', itemCount: 16, weight: '208.00' });
    const rows = await planned();
    expect(rows).toHaveLength(3);
    expect(rows.find((row) => row.itemId === bottles.id)).toMatchObject({ clientId: client.id, deliveryAddressId: address.id, container: 'pallet', itemCount: 10, weight: '4850.00' });
  });

  it('logs the planning and shows on the next read of the lists', async () => {
    const { order, tables, bottles } = await scene();
    expect((await get('/shipments')).body.total).toBe(0);
    expect(await (await get('/shipments/unplanned')).body).toHaveLength(1);

    await plan({ orderId: order.id, shipments: [{ itemId: tables.id, itemCount: 24, mode: 'Road FTL' }, { itemId: bottles.id, itemCount: 10, mode: 'Road FTL' }] }, 201);

    expect((await get('/shipments')).body.total).toBe(2);
    expect((await get('/shipments/unplanned')).body).toEqual([]);
    expect(await db.select().from(statusChangeLog).where(eq(statusChangeLog.entityType, 'shipment'))).toHaveLength(2);
  });

  it('plans only what is still unplanned', async () => {
    const { order, tables, bottles } = await scene();
    await createShipmentFor(order, tables.id, { itemCount: 16 });

    await plan({ orderId: order.id, shipments: [{ itemId: tables.id, itemCount: 8, mode: 'Road FTL' }, { itemId: bottles.id, itemCount: 10, mode: 'Road FTL' }] }, 201);

    expect(await planned()).toHaveLength(3);
  });

  it.each([
    ['counts that fall short of the order', (t: number, b: number) => [{ itemId: t, itemCount: 20, mode: 'Road FTL' }, { itemId: b, itemCount: 10, mode: 'Road FTL' }]],
    ['counts that go over the order', (t: number, b: number) => [{ itemId: t, itemCount: 25, mode: 'Road FTL' }, { itemId: b, itemCount: 10, mode: 'Road FTL' }]],
    ['an item left out', (t: number) => [{ itemId: t, itemCount: 24, mode: 'Road FTL' }]],
    ['an item twice with the wrong total', (t: number, b: number) => [{ itemId: t, itemCount: 12, mode: 'Road FTL' }, { itemId: t, itemCount: 11, mode: 'Road FTL' }, { itemId: b, itemCount: 10, mode: 'Road FTL' }]],
    ['a count of zero', (t: number, b: number) => [{ itemId: t, itemCount: 0, mode: 'Road FTL' }, { itemId: b, itemCount: 10, mode: 'Road FTL' }]],
    ['an unknown mode', (t: number, b: number) => [{ itemId: t, itemCount: 24, mode: 'Teleport' }, { itemId: b, itemCount: 10, mode: 'Road FTL' }]],
    ['no shipments', () => []],
  ])('given %s, responds 400 and plans nothing', async (_case, lines) => {
    const { order, tables, bottles } = await scene();

    await plan({ orderId: order.id, shipments: lines(tables.id, bottles.id) }, 400);

    expect(await planned()).toHaveLength(0);
  });

  it("refuses another client's item, an unknown order, and a closed or fulfilled one, planning nothing", async () => {
    const { order, tables, bottles, client, address } = await scene();
    const other = await createClient({ name: 'Harbor Street' });
    const foreign = await createItem(other.id);
    const closed = await createOrder(client.id, { deliveryAddressId: address.id, status: 'closed' });
    await createOrderItem(closed.id, tables.id, 1);

    await plan({ orderId: order.id, shipments: [{ itemId: foreign.id, itemCount: 24, mode: 'Road FTL' }, { itemId: bottles.id, itemCount: 10, mode: 'Road FTL' }] }, 400);
    await plan({ orderId: 999999, shipments: [{ itemId: tables.id, itemCount: 1, mode: 'Road FTL' }] }, 404);
    await plan({ orderId: closed.id, shipments: [{ itemId: tables.id, itemCount: 1, mode: 'Road FTL' }] }, 400);

    expect(await planned()).toHaveLength(0);
  });

  it.each(PLANNERS)('lets %s plan', async (role) => {
    const { order, tables, bottles } = await scene();

    await plan({ orderId: order.id, shipments: [{ itemId: tables.id, itemCount: 24, mode: 'Road FTL' }, { itemId: bottles.id, itemCount: 10, mode: 'Road FTL' }] }, 201, role);
  });

  it.each(ROLES.filter((role) => !PLANNERS.includes(role)))('refuses %s with 403', async (role) => {
    const { order, tables, bottles } = await scene();

    await plan({ orderId: order.id, shipments: [{ itemId: tables.id, itemCount: 24, mode: 'Road FTL' }, { itemId: bottles.id, itemCount: 10, mode: 'Road FTL' }] }, 403, role);

    expect(await planned()).toHaveLength(0);
  });
});

describe('adding one shipment', () => {
  const add = async (body: object, status: number) => api().post('/shipments').set(await as()).send(body).expect(status);

  it('creates a pending shipment from the order and item, and refuses more than is left to plan', async () => {
    const { order, tables } = await scene();

    const res = await add({ orderId: order.id, itemId: tables.id, itemCount: 20, mode: 'Road FTL' }, 201);

    expect(res.body).toMatchObject({ status: 'pending', container: 'alone', itemCount: 20, weight: '260.00' });
    await add({ orderId: order.id, itemId: tables.id, itemCount: 5, mode: 'Road FTL' }, 400);
    await add({ orderId: order.id, itemId: tables.id, itemCount: 4, mode: 'Road FTL' }, 201);
  });
});

describe('changing a shipment', () => {
  const patch = async (id: number, change: object, status: number, role: Role = 'Dispatcher') =>
    api().patch(`/shipments/${id}`).set(await as(role)).send(change).expect(status);

  async function booked() {
    const { order, tables } = await scene();
    const carrier = await createCarrier({ name: 'Redline Carriers', modes: ['Road FTL', 'Road LTL'] });
    const shipment = await createShipmentFor(order, tables.id, { mode: 'Road FTL' });
    return { shipment, carrier, order, tables };
  }

  it.each(PLANNERS)('lets %s change the status, mode, pickup warehouse and estimated delivery', async (role) => {
    const { shipment } = await booked();
    const warehouse = await createWarehouse('WH02');

    const res = await patch(shipment.id, { status: 'delayed', mode: 'Road LTL', pickupWarehouseId: warehouse.id, estimatedDeliveryAt: '2026-11-20T17:00:00-08:00' }, 200, role);

    expect(res.body).toMatchObject({ status: 'delayed', mode: 'Road LTL', pickup: { id: warehouse.id }, estimatedDeliveryAt: '2026-11-21T01:00:00.000Z' });
  });

  it('keeps notes, without the spaces around them, and clears them', async () => {
    const { shipment } = await booked();
    expect((await get(`/shipments/${shipment.id}`)).body.notes).toBeNull();

    await patch(shipment.id, { notes: '  Dock closes at 4  ' }, 200);
    expect((await get(`/shipments/${shipment.id}`)).body.notes).toBe('Dock closes at 4');

    await patch(shipment.id, { notes: null }, 200);
    expect((await get(`/shipments/${shipment.id}`)).body.notes).toBeNull();
  });

  it.each(ACCOUNTING)('refuses %s changing the notes', async (role) => {
    const { shipment } = await booked();

    await patch(shipment.id, { notes: 'Dock closes at 4' }, 403, role);

    expect((await get(`/shipments/${shipment.id}`)).body.notes).toBeNull();
  });

  it('assigns a carrier that offers the shipment’s mode, and clears it again', async () => {
    const { shipment, carrier } = await booked();

    expect((await patch(shipment.id, { carrierId: carrier.id }, 200)).body.carrier).toMatchObject({ id: carrier.id, name: 'Redline Carriers' });
    expect((await patch(shipment.id, { carrierId: null }, 200)).body.carrier).toBeNull();
  });

  it('refuses a carrier that does not offer the mode, and a change of mode the carrier does not offer', async () => {
    const { shipment, carrier } = await booked();
    const air = await createCarrier({ name: 'Skyline', modes: ['Air'] });

    await patch(shipment.id, { carrierId: air.id }, 400);
    await patch(shipment.id, { carrierId: carrier.id }, 200);
    await patch(shipment.id, { mode: 'Air' }, 400);
    expect((await db.select().from(shipments).where(eq(shipments.id, shipment.id)))[0]).toMatchObject({ carrierId: carrier.id, mode: 'Road FTL' });
  });

  it.each([
    ['an unknown status', { status: 'lost' }],
    ['an unknown mode', { mode: 'Teleport' }],
    ['an unknown carrier', { carrierId: 999999 }],
    ['an unknown warehouse', { pickupWarehouseId: 999999 }],
    ['a count of its own', { itemCount: 3 }],
    ['an item of its own', { itemId: 1 }],
    ['an estimate with no offset', { estimatedDeliveryAt: '2026-11-20' }],
    ['blank notes', { notes: '  ' }],
    ['nothing at all', {}],
  ])('given %s, responds 400 and changes nothing', async (_case, change) => {
    const { shipment } = await booked();

    await patch(shipment.id, change, 400);

    expect((await db.select().from(shipments).where(eq(shipments.id, shipment.id)))[0]).toMatchObject({ status: 'pending', mode: 'Road FTL', carrierId: null });
  });

  it('is 404 for one that does not exist', async () => {
    await patch(999999, { status: 'delayed' }, 404);
  });

  it.each(ROLES.filter((role) => !PLANNERS.includes(role) && !ACCOUNTING.includes(role)))('refuses %s with 403', async (role) => {
    const { shipment } = await booked();

    await patch(shipment.id, { status: 'delayed' }, 403, role);

    expect((await db.select().from(shipments).where(eq(shipments.id, shipment.id)))[0].status).toBe('pending');
  });

  it('shows a change on the next read, and logs it', async () => {
    const { shipment } = await booked();
    expect((await get('/shipments')).body.data[0].status).toBe('pending');

    await patch(shipment.id, { status: 'flagged' }, 200);

    expect((await get('/shipments')).body.data[0].status).toBe('flagged');
    expect((await get('/shipments/counts')).body.flagged).toBe(1);
    expect(await db.select().from(statusChangeLog).where(eq(statusChangeLog.entityType, 'shipment'))).not.toHaveLength(0);
  });

  describe('reopening a delivered shipment', () => {
    async function delivered() {
      const { order, tables } = await scene();
      return createShipmentFor(order, tables.id, { status: 'delivered' });
    }
    const statusOf = async (id: number) => (await db.select().from(shipments).where(eq(shipments.id, id)))[0].status;

    it.each(['pending', 'in transit', 'delayed', 'flagged'] as const)('needs a reason to go back to %s', async (status) => {
      const shipment = await delivered();

      await patch(shipment.id, { status }, 400);

      expect(await statusOf(shipment.id)).toBe('delivered');
    });

    it('takes the reason for the audit log only, and logs it', async () => {
      const shipment = await delivered();

      const res = await patch(shipment.id, { status: 'in transit', reason: 'Delivered to the wrong store' }, 200);

      expect(res.body.status).toBe('in transit');
      expect(res.body).not.toHaveProperty('reason');
      const entries = await db.select().from(statusChangeLog).where(eq(statusChangeLog.entityType, 'shipment'));
      expect(entries.map((entry) => entry.reason)).toContain('Delivered to the wrong store');
    });

    it('needs no reason for a change that leaves it delivered', async () => {
      const shipment = await delivered();

      await patch(shipment.id, { status: 'delivered' }, 200);
      await patch(shipment.id, { estimatedDeliveryAt: '2026-11-20T17:00:00Z' }, 200);
    });

    it('needs no reason to change a shipment that is not delivered', async () => {
      const { order, tables } = await scene();
      const shipment = await createShipmentFor(order, tables.id, { status: 'pending' });

      await patch(shipment.id, { status: 'delayed' }, 200);
    });

    it.each([
      ['a reason on its own', { reason: 'Because' }],
      ['a blank reason', { status: 'in transit', reason: '   ' }],
      ['a reason over 100 characters', { status: 'in transit', reason: 'x'.repeat(101) }],
    ])('given %s, responds 400 and changes nothing', async (_case, change) => {
      const shipment = await delivered();

      await patch(shipment.id, change, 400);

      expect(await statusOf(shipment.id)).toBe('delivered');
    });
  });

  describe('the carrier invoice', () => {
    let invoiceCount = 0;
  async function invoiced() {
      const { shipment, carrier, order, tables } = await booked();
      await patch(shipment.id, { carrierId: carrier.id }, 200);
      const invoiceFor = async (carrierId: number) =>
        (
          await db
            .insert(carrierInvoices)
            .values({ receivedAt: day(15), deadline: day(30), carrierId, invoiceNumber: `N-${carrierId}-${++invoiceCount}`, amount: '100.00', status: 'unprocessed', url: 'f' })
            .returning()
        )[0];
      return { shipment, carrier, order, tables, invoice: await invoiceFor(carrier.id), invoiceFor };
    }

    it.each(ACCOUNTING)('lets %s link and clear one from the shipment’s carrier', async (role) => {
      const { shipment, invoice } = await invoiced();

      expect((await patch(shipment.id, { carrierInvoiceId: invoice.id }, 200, role)).body.carrierInvoice).toMatchObject({ id: invoice.id });
      expect((await patch(shipment.id, { carrierInvoiceId: null }, 200, role)).body.carrierInvoice).toBeNull();
    });

    it("refuses another carrier's invoice, and any invoice while there is no carrier", async () => {
      const { shipment, invoiceFor, order, tables } = await invoiced();
      const other = await createCarrier({ name: 'Other' });

      await patch(shipment.id, { carrierInvoiceId: (await invoiceFor(other.id)).id }, 400, 'Accounting Operations');

      const bare = await createShipmentFor(order, tables.id);
      await patch(bare.id, { carrierInvoiceId: (await invoiceFor(other.id)).id }, 400, 'Accounting Operations');
    });

    it.each(PLANNERS)('refuses %s linking one', async (role) => {
      const { shipment, invoice } = await invoiced();

      await patch(shipment.id, { carrierInvoiceId: invoice.id }, 403, role);

      expect((await db.select().from(shipments).where(eq(shipments.id, shipment.id)))[0].carrierInvoiceId).toBeNull();
    });

    it.each(ACCOUNTING)('refuses %s changing anything but the link, alone or with it', async (role) => {
      const { shipment, invoice } = await invoiced();

      await patch(shipment.id, { status: 'delivered' }, 403, role);
      await patch(shipment.id, { status: 'delivered', carrierInvoiceId: invoice.id }, 403, role);

      expect((await db.select().from(shipments).where(eq(shipments.id, shipment.id)))[0]).toMatchObject({ carrierInvoiceId: null, status: 'pending' });
    });

    describe('given someone who both plans and links invoices', () => {
      const patchAsBoth = async (id: number, change: object, status: number) =>
        api().patch(`/shipments/${id}`).set((await signedIn({ roles: ['Dispatcher', 'Accounting Operations'] })).header).send(change).expect(status);

      it('saves the link together with other changes', async () => {
        const { shipment, invoice } = await invoiced();

        const res = await patchAsBoth(shipment.id, { carrierInvoiceId: invoice.id, status: 'delayed', notes: 'Dock closes at 4' }, 200);

        expect(res.body).toMatchObject({ carrierInvoice: { id: invoice.id }, status: 'delayed', notes: 'Dock closes at 4' });
      });

      it("keeps the new carrier's invoice when both are set at once", async () => {
        const { shipment, invoiceFor } = await invoiced();
        const second = await createCarrier({ name: 'Second', modes: ['Road FTL'] });
        const theirs = await invoiceFor(second.id);

        const res = await patchAsBoth(shipment.id, { carrierId: second.id, carrierInvoiceId: theirs.id }, 200);

        expect(res.body).toMatchObject({ carrier: { id: second.id }, carrierInvoice: { id: theirs.id } });
      });

      it("refuses the old carrier's invoice with a new carrier, changing nothing", async () => {
        const { shipment, carrier, invoice } = await invoiced();
        const second = await createCarrier({ name: 'Second', modes: ['Road FTL'] });

        await patchAsBoth(shipment.id, { carrierId: second.id, carrierInvoiceId: invoice.id }, 400);

        expect((await db.select().from(shipments).where(eq(shipments.id, shipment.id)))[0]).toMatchObject({ carrierId: carrier.id, carrierInvoiceId: null });
      });
    });

    it.each(PLANNERS)('refuses %s linking one along with a change they may make', async (role) => {
      const { shipment, invoice } = await invoiced();

      await patch(shipment.id, { status: 'delayed', carrierInvoiceId: invoice.id }, 403, role);

      expect((await db.select().from(shipments).where(eq(shipments.id, shipment.id)))[0]).toMatchObject({ carrierInvoiceId: null, status: 'pending' });
    });

    it('clears the link when the carrier is changed, since the invoice belonged to the old one', async () => {
      const { shipment, invoice } = await invoiced();
      await patch(shipment.id, { carrierInvoiceId: invoice.id }, 200, 'Accounting Operations');
      const second = await createCarrier({ name: 'Second', modes: ['Road FTL'] });

      const res = await patch(shipment.id, { carrierId: second.id }, 200);

      expect(res.body.carrierInvoice).toBeNull();
    });
  });
});

describe('route stops', () => {
  const put = async (id: number, stops: unknown, status: number, role: Role = 'Dispatcher') =>
    api().put(`/shipments/${id}/stops`).set(await as(role)).send({ stops }).expect(status);
  const stop = (label: string, latitude = 45.5, longitude = -122.6) => ({ label, latitude, longitude });
  const labels = async (id: number) => (await get(`/shipments/${id}`)).body.stops.map((s: { label: string }) => s.label);

  async function shipment() {
    const { order, tables } = await scene();
    return createShipmentFor(order, tables.id);
  }

  it.each(PLANNERS)('lets %s set the stops in order, and a reroute replaces them', async (role) => {
    const { id } = await shipment();

    await put(id, [stop('A'), stop('B'), stop('C')], 200, role);
    expect(await labels(id)).toEqual(['A', 'B', 'C']);

    await put(id, [stop('A'), stop('D')], 200, role);
    expect(await labels(id)).toEqual(['A', 'D']);
  });

  it('gives each stop its position and coordinates, and clears them with an empty list', async () => {
    const { id } = await shipment();

    await put(id, [stop('A', 45.5152, -122.6784)], 200);
    expect((await get(`/shipments/${id}`)).body.stops).toEqual([{ position: 1, label: 'A', latitude: 45.5152, longitude: -122.6784 }]);

    await put(id, [], 200);
    expect(await labels(id)).toEqual([]);
  });

  it.each([
    ['a blank label', [stop('  ')]],
    ['a latitude above 90', [stop('A', 91, 0)]],
    ['a longitude below -180', [stop('A', 0, -181)]],
    ['coordinates that are not numbers', [{ label: 'A', latitude: 'north', longitude: 'west' }]],
    ['a position of its own', [{ ...stop('A'), position: 5 }]],
  ])('given %s, responds 400 and keeps the stops it had', async (_case, stops) => {
    const { id } = await shipment();
    await put(id, [stop('Keep')], 200);

    await put(id, stops, 400);

    expect(await labels(id)).toEqual(['Keep']);
  });

  it('is 404 for a shipment that does not exist', async () => {
    await put(999999, [stop('A')], 404);
  });

  it.each(ROLES.filter((role) => !PLANNERS.includes(role)))('refuses %s with 403', async (role) => {
    const { id } = await shipment();

    await put(id, [stop('A')], 403, role);

    expect(await labels(id)).toEqual([]);
  });
});

describe('deleting a shipment', () => {
  it('needs a reason, logs it, and takes the shipment off the lists and back into what is left to plan', async () => {
    const { order, tables } = await scene();
    const shipment = await createShipmentFor(order, tables.id, { itemCount: 24 });
    const del = async (body: object, status: number) => api().delete(`/shipments/${shipment.id}`).set(await as()).send(body).expect(status);

    await del({}, 400);
    await del({ reason: 'Planned in error' }, 204);

    expect((await get('/shipments')).body.total).toBe(0);
    const [entry] = await db.select().from(statusChangeLog).where(eq(statusChangeLog.action, 'delete'));
    expect(entry).toMatchObject({ entityType: 'shipment', entityId: String(shipment.id), reason: 'Planned in error' });
    expect((await get('/shipments/unplanned')).body[0].lines[0]).toMatchObject({ remaining: 24 });
  });
});

describe('caching', () => {
  const asOps = async () => as('Operations Management');
  const rows = async (query = '') => (await api().get(`/shipments${query}`).set(await asOps()).expect(200)).body.data;
  const details = async (id: number) => (await api().get(`/shipments/${id}`).set(await asOps()).expect(200)).body;

  it('shows the order’s shipments shipped of total at once', async () => {
    const { order, tables } = await scene();
    const shipment = await createShipmentFor(order, tables.id, { itemCount: 1 });
    const orderRow = async () => (await api().get('/orders').set(await asOps())).body.data[0];
    expect(await orderRow()).toMatchObject({ shipmentsTotal: 1, shipmentsShipped: 0 });

    await db.update(shipments).set({ sentAt: new Date() }).where(eq(shipments.id, shipment.id));

    expect(await orderRow()).toMatchObject({ shipmentsTotal: 1, shipmentsShipped: 1 });
  });

  it('shows a status changed outside Pacer at once, and other details after 24 hours', async () => {
    const { order, tables } = await scene();
    const shipment = await createShipmentFor(order, tables.id, { estimatedDeliveryAt: day(12) });
    await rows();
    await details(shipment.id);

    await db.update(shipments).set({ status: 'flagged', estimatedDeliveryAt: day(20) }).where(eq(shipments.id, shipment.id));

    expect((await rows())[0]).toMatchObject({ status: 'flagged', estimatedDeliveryAt: day(12).toISOString() });
    expect(await details(shipment.id)).toMatchObject({ status: 'flagged', estimatedDeliveryAt: day(12).toISOString() });
    vi.setSystemTime(Date.now() + 24 * 3_600_000 - 60_000);
    expect((await rows())[0].estimatedDeliveryAt).toBe(day(12).toISOString());
    vi.setSystemTime(Date.now() + 60_000);
    expect((await rows())[0].estimatedDeliveryAt).toBe(day(20).toISOString());
    expect((await details(shipment.id)).estimatedDeliveryAt).toBe(day(20).toISOString());
  });

  it('shows what is written through Pacer at once: a plan, a change, new stops and a delete', async () => {
    const { order, tables, bottles } = await scene();
    expect(await rows()).toEqual([]);

    await api().post('/shipments/plan').set(await as()).send({
      orderId: order.id,
      shipments: [{ itemId: tables.id, itemCount: 24, mode: 'Road FTL' }, { itemId: bottles.id, itemCount: 10, mode: 'Road FTL' }],
    }).expect(201);
    const [first] = await rows();
    expect(await rows()).toHaveLength(2);
    await details(first.id);

    await api().patch(`/shipments/${first.id}`).set(await as()).send({ mode: 'Road LTL' }).expect(200);
    expect((await details(first.id)).mode).toBe('Road LTL');
    expect((await rows()).find((row: { id: number }) => row.id === first.id).mode).toBe('Road LTL');

    await api().put(`/shipments/${first.id}/stops`).set(await as()).send({ stops: [{ label: 'A', latitude: 1, longitude: 2 }] }).expect(200);
    expect((await details(first.id)).stops).toHaveLength(1);

    await api().delete(`/shipments/${first.id}`).set(await as()).send({ reason: 'Planned in error' }).expect(204);
    expect(await rows()).toHaveLength(1);
    await api().get(`/shipments/${first.id}`).set(await asOps()).expect(404);
  });

  it('shows a renamed client, carrier, address, item or warehouse at once', async () => {
    const { order, tables, client, address } = await scene();
    const carrier = await createCarrier({ name: 'Redline Carriers', modes: ['Road FTL'] });
    const warehouse = await createWarehouse('WH01', { name: 'Central DC' });
    const [invoice] = await db
      .insert(carrierInvoices)
      .values({ receivedAt: day(15), deadline: day(30), carrierId: carrier.id, invoiceNumber: 'NL-1', amount: '1.00', status: 'unprocessed', url: 'f' })
      .returning();
    const shipment = await createShipmentFor(order, tables.id, { carrierId: carrier.id, pickupWarehouseId: warehouse.id, carrierInvoiceId: invoice.id });
    const manager = await asOps();
    const before = await details(shipment.id);
    expect([before.client, before.carrier.name, before.destination.nickname, before.item.name, before.pickup.name, before.carrierInvoice.invoiceNumber]).toEqual([
      'Maple & Birch Retail', 'Redline Carriers', 'Store 14', 'Oak side table', 'Central DC', 'NL-1',
    ]);
    await rows();

    await api().patch(`/clients/${client.id}`).set(manager).send({ name: 'Maple Retail' }).expect(200);
    await api().patch(`/carriers/${carrier.id}`).set(manager).send({ name: 'Redline Freight' }).expect(200);
    await api().patch(`/shipping-addresses/${address.id}`).set(manager).send({ nickname: 'Store 15' }).expect(200);
    await api().patch(`/items/${tables.id}`).set(manager).send({ name: 'Walnut side table' }).expect(200);
    await api().patch(`/warehouse-codes/${warehouse.id}`).set(manager).send({ name: 'North DC' }).expect(200);

    const after = await details(shipment.id);
    expect([after.client, after.carrier.name, after.destination.nickname, after.item.name, after.pickup.name, after.carrierInvoice.invoiceNumber]).toEqual([
      'Maple Retail', 'Redline Freight', 'Store 15', 'Walnut side table', 'North DC', 'NL-1',
    ]);
    expect((await rows())[0]).toMatchObject({ carrier: { name: 'Redline Freight' }, destination: { nickname: 'Store 15' }, item: { name: 'Walnut side table' } });
  });

  it('does not cache filtered lists, the counts or the orders awaiting a plan', async () => {
    const { order, tables } = await scene();
    const shipment = await createShipmentFor(order, tables.id, { status: 'in transit' });
    expect(await rows('?status=delayed')).toEqual([]);
    expect((await api().get('/shipments/counts').set(await asOps())).body).toEqual({ delayed: 0, flagged: 0 });
    expect((await api().get('/shipments/unplanned').set(await asOps())).body[0].lines[0].remaining).toBe(14);

    await db.update(shipments).set({ status: 'delayed', itemCount: 20 }).where(eq(shipments.id, shipment.id));

    expect((await rows('?status=delayed')).map((row: { id: number }) => row.id)).toEqual([shipment.id]);
    expect((await api().get('/shipments/counts').set(await asOps())).body).toEqual({ delayed: 1, flagged: 0 });
    expect((await api().get('/shipments/unplanned').set(await asOps())).body[0].lines[0].remaining).toBe(4);
  });
});
