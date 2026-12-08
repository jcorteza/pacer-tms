/** What orders add to the generic resource routes (see resources.e2e-spec.ts for those and who may use them). */
import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { orders, statusChangeLog } from '../src/db/schema.js';
import {
  closeDatabase,
  createClient,
  createItem,
  createOrder,
  createOrderItem,
  createShipmentFor,
  createShippingAddress,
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
  // Only the clock is faked, so cached entries can be aged. Sessions are checked against the database's clock.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-17T20:00:00.000Z'));
  await resetDatabase();
});
afterEach(() => vi.useRealTimers());

/** The rule under test, written out here so the spec states it independently. */
const ORDER_ROLES: Role[] = ['Operations Management', 'Dispatcher', 'Customer Service'];
const ACCOUNTING: Role[] = ['Accounting Operations', 'Accounting Management'];
const OTHERS = ROLES.filter((role) => !ORDER_ROLES.includes(role));
const NO_ACCESS = OTHERS.filter((role) => !ACCOUNTING.includes(role));
const ESTIMATORS: Role[] = ['Operations Management', 'Dispatcher'];

const as = async (role: Role = 'Customer Service') => (await signedIn({ roles: [role] })).header;
type Query = Record<string, string | number>;
const list = async (query: Query = {}) => (await api().get('/orders').query(query).set(await as()).expect(200)).body;
const codes = async (query: Query = {}): Promise<string[]> => (await list(query)).data.map((o: { code: string }) => o.code);

async function maple() {
  const client = await createClient({ name: 'Maple & Birch Retail' });
  const address = await createShippingAddress(client.id, { nickname: 'Store 14', address: '1180 Alder St', city: 'Portland', state: 'OR', zip: '97205' });
  const item = await createItem(client.id, { sku: 'MHG-2210', name: 'Oak side table', weightLbs: '13.00' });
  return { client, address, item };
}

const day = (n: number) => new Date(Date.UTC(2026, 10, n, 12));

describe('accounting', () => {
  it.each(ACCOUNTING)('lets %s read orders but not change them', async (role) => {
    const { client } = await maple();
    const order = await createOrder(client.id, { status: 'flagged' });
    const header = await as(role);

    expect((await api().get('/orders').set(header).expect(200)).body.total).toBe(1);
    expect((await api().get('/orders/attention').set(header).expect(200)).body).toHaveLength(1);
    expect((await api().get(`/orders/${order.id}`).set(header).expect(200)).body.id).toBe(order.id);

    await api().patch(`/orders/${order.id}`).set(header).send({ notes: 'Mine' }).expect(403);
    await api().delete(`/orders/${order.id}`).set(header).send({ reason: 'Mistake' }).expect(403);
  });

  it.each(NO_ACCESS)('refuses %s reading orders with 403', async (role) => {
    await api().get('/orders').set(await as(role)).expect(403);
  });
});

describe('listed orders', () => {
  it('gives each order its number, client, destination, dates, status and shipments shipped of total', async () => {
    const { client, address, item } = await maple();
    const order = await createOrder(client.id, {
      deliveryAddressId: address.id,
      requestedDeliveryAt: day(19),
      estimatedDeliveryAt: day(18),
      status: 'in progress',
      notes: 'Rebooked for Monday.',
    });
    await createShipmentFor(order, item.id, { sentAt: day(16) });
    await createShipmentFor(order, item.id, { sentAt: day(16) });
    await createShipmentFor(order, item.id);

    const [row] = (await list()).data;

    expect(row).toMatchObject({
      id: order.id,
      code: `ORD-${order.id}`,
      client: 'Maple & Birch Retail',
      deliveryAddressId: address.id,
      destination: { id: address.id, nickname: 'Store 14', address: '1180 Alder St', city: 'Portland', state: 'OR', zip: '97205' },
      requestedDeliveryAt: day(19).toISOString(),
      estimatedDeliveryAt: day(18).toISOString(),
      status: 'in progress',
      shipmentsShipped: 2,
      shipmentsTotal: 3,
      notes: 'Rebooked for Monday.',
    });
  });

  it('gives a destination with no nickname as null there, and no estimate as null', async () => {
    const client = await createClient();
    const address = await createShippingAddress(client.id, { nickname: null, address: '9 Dock Rd', city: 'Reno', state: 'NV' });
    await createOrder(client.id, { deliveryAddressId: address.id });

    expect((await list()).data[0]).toMatchObject({ destination: { id: address.id, nickname: null, address: '9 Dock Rd', city: 'Reno' }, estimatedDeliveryAt: null });
  });

  it('comes from the earliest requested delivery to the latest, ten to a page, with the total', async () => {
    const client = await createClient();
    const ids: number[] = [];
    // Added latest first, so neither the order they were added in nor their numbers give the order.
    for (let n = 11; n >= 1; n--) ids.push((await createOrder(client.id, { requestedDeliveryAt: day(n) })).id);

    const first = await list();

    expect(first).toMatchObject({ page: 1, pageSize: 10, total: 11, totalPages: 2 });
    expect(first.data[0].code).toBe(`ORD-${ids[10]}`);
    expect(first.data[9].code).toBe(`ORD-${ids[1]}`);
    expect(await codes({ page: 2 })).toEqual([`ORD-${ids[0]}`]);
  });

  it('puts orders wanted the same day in the order they were added', async () => {
    const client = await createClient();
    const first = await createOrder(client.id, { requestedDeliveryAt: day(10) });
    const second = await createOrder(client.id, { requestedDeliveryAt: day(10) });

    expect(await codes()).toEqual([`ORD-${first.id}`, `ORD-${second.id}`]);
  });

  it('leaves out closed orders everywhere in the list, though they are kept', async () => {
    const { client } = await maple();
    const open = await createOrder(client.id, { status: 'open' });
    const fulfilled = await createOrder(client.id, { status: 'fulfilled' });
    const closed = await createOrder(client.id, { status: 'closed', notes: 'Wrapped up' });

    expect(await codes()).toEqual([`ORD-${open.id}`, `ORD-${fulfilled.id}`]);
    expect((await list()).total).toBe(2);
    expect(await codes({ search: 'wrapped' })).toEqual([]);
    expect(await codes({ search: 'maple' })).toEqual([`ORD-${open.id}`, `ORD-${fulfilled.id}`]);
    expect(await codes({ filter: 'no plan' })).toEqual([`ORD-${open.id}`, `ORD-${fulfilled.id}`]);
    const [saved] = await db.select().from(orders).where(eq(orders.id, closed.id));
    expect(saved.deletedAt).toBeNull();
    await api().get(`/orders/${closed.id}`).set(await as()).expect(200);
  });

  it('drops an order closed outside Pacer at once, though its list is cached', async () => {
    const client = await createClient();
    const staying = await createOrder(client.id);
    const closing = await createOrder(client.id);
    expect(await codes()).toHaveLength(2);

    await db.update(orders).set({ status: 'closed' }).where(eq(orders.id, closing.id));

    expect(await codes()).toEqual([`ORD-${staying.id}`]);
  });

  it('filters to open orders, flagged orders, or orders with no shipments', async () => {
    const { client, item } = await maple();
    const open = await createOrder(client.id, { status: 'open' });
    const progress = await createOrder(client.id, { status: 'in progress' });
    const flagged = await createOrder(client.id, { status: 'flagged' });
    await createOrder(client.id, { status: 'closed' });
    await createOrder(client.id, { status: 'fulfilled' });
    await createShipmentFor(progress, item.id);
    await createShipmentFor(flagged, item.id);

    expect((await codes({ filter: 'open' })).sort()).toEqual([`ORD-${open.id}`, `ORD-${progress.id}`, `ORD-${flagged.id}`].sort());
    expect(await codes({ filter: 'flagged' })).toEqual([`ORD-${flagged.id}`]);
    expect((await list({ filter: 'no plan' })).total).toBe(2); // the open one and the fulfilled one; closed ones are never listed
  });

  it('searches the order number, the client name and the destination, ignoring capitals', async () => {
    const { client, address } = await maple();
    const other = await createClient({ name: 'Harbor Street Grocers' });
    const mine = await createOrder(client.id, { deliveryAddressId: address.id });
    await createOrder(other.id);

    for (const search of [`ORD-${mine.id}`, 'birch retail', 'MAPLE', 'alder', 'portland', 'store 14']) {
      expect(await codes({ search }), search).toEqual([`ORD-${mine.id}`]);
    }
  });

  it('combines the search with a filter', async () => {
    const { client } = await maple();
    const flagged = await createOrder(client.id, { status: 'flagged' });
    await createOrder(client.id, { status: 'open' });

    expect(await codes({ search: 'maple', filter: 'flagged' })).toEqual([`ORD-${flagged.id}`]);
  });

  it('leaves out deleted orders', async () => {
    const client = await createClient();
    await createOrder(client.id, { deletedAt: new Date() });

    expect(await list()).toMatchObject({ data: [], total: 0 });
  });

  it.each([
    ['an unknown filter', { filter: 'delayed' }],
    ['a page of zero', { page: 0 }],
  ])('given %s, responds 400', async (_case, query) => {
    await api().get('/orders').query(query).set(await as()).expect(400);
  });
});

describe('GET /orders/attention', () => {
  it('lists the flagged orders, the earliest requested delivery first, with their notes', async () => {
    const client = await createClient();
    // Added in the opposite order, to show it goes by the delivery wanted.
    const later = await createOrder(client.id, { status: 'flagged', requestedDeliveryAt: day(20), createdAt: day(1), notes: 'Reefer alarm.' });
    const sooner = await createOrder(client.id, { status: 'flagged', requestedDeliveryAt: day(12), createdAt: day(5), notes: 'Damaged pallet.' });
    await createOrder(client.id, { status: 'open', requestedDeliveryAt: day(1) });

    const res = await api().get('/orders/attention').set(await as()).expect(200);

    expect(res.body.map((o: { code: string; notes: string }) => [o.code, o.notes])).toEqual([
      [`ORD-${sooner.id}`, 'Damaged pallet.'],
      [`ORD-${later.id}`, 'Reefer alarm.'],
    ]);
  });
});

describe('an order in full', () => {
  it('has its items, with weights, and its shipments, with their numbers', async () => {
    const { client, address, item } = await maple();
    const planter = await createItem(client.id, { sku: 'MHG-0042', name: 'Ceramic planter', weightLbs: '12.00' });
    const order = await createOrder(client.id, { deliveryAddressId: address.id });
    await createOrderItem(order.id, item.id, 24);
    await createOrderItem(order.id, planter.id, 36);
    const shipment = await createShipmentFor(order, item.id, { itemCount: 24, status: 'in transit' });

    const res = await api().get(`/orders/${order.id}`).set(await as()).expect(200);

    expect(res.body.items).toEqual([
      { itemId: item.id, sku: 'MHG-2210', name: 'Oak side table', quantity: 24, weightLbs: '312.00' },
      { itemId: planter.id, sku: 'MHG-0042', name: 'Ceramic planter', quantity: 36, weightLbs: '432.00' },
    ]);
    expect(res.body.shipments).toEqual([
      { id: shipment.id, number: `ORD-${order.id}-${shipment.id}`, name: 'Oak side table', quantity: 24, status: 'in transit' },
    ]);
  });

  it('has no shipments, as an empty list, before they are planned', async () => {
    const { client } = await maple();
    const order = await createOrder(client.id);

    expect((await api().get(`/orders/${order.id}`).set(await as()).expect(200)).body.shipments).toEqual([]);
  });
});

describe('adding an order', () => {
  const body = async () => {
    const { client, address, item } = await maple();
    return { clientId: client.id, deliveryAddressId: address.id, requestedDeliveryAt: day(19).toISOString(), items: [{ itemId: item.id, quantity: 24 }] };
  };
  const post = async (payload: object, status: number, role: Role = 'Customer Service') =>
    api().post('/orders').set(await as(role)).send(payload).expect(status);

  it.each(ORDER_ROLES)('lets %s add one, open, with its items and no estimate', async (role) => {
    const res = await post({ ...(await body()), clientReference: 'MHG-PO-77120' }, 201, role);

    expect(res.body).toMatchObject({
      code: `ORD-${res.body.id}`,
      status: 'open',
      clientReference: 'MHG-PO-77120',
      estimatedDeliveryAt: null,
      items: [{ quantity: 24 }],
      shipments: [],
    });
  });

  it("refuses an address that isn't the client's, an item that isn't theirs, and a repeated item", async () => {
    const mine = await body();
    const other = await createClient();
    const theirAddress = await createShippingAddress(other.id);
    const theirItem = await createItem(other.id);

    await post({ ...mine, deliveryAddressId: theirAddress.id }, 400);
    await post({ ...mine, items: [{ itemId: theirItem.id, quantity: 1 }] }, 400);
    await post({ ...mine, items: [...mine.items, ...mine.items] }, 400);
  });

  it.each([
    ['no items', { items: [] }],
    ['a quantity of zero', { items: [{ itemId: 1, quantity: 0 }] }],
    ['a quantity that is not whole', { items: [{ itemId: 1, quantity: 1.5 }] }],
    ['no client', { clientId: undefined }],
    ['no address', { deliveryAddressId: undefined }],
    ['no requested delivery', { requestedDeliveryAt: undefined }],
    ['a status of its own', { status: 'closed' }],
    ['an estimate of its own', { estimatedDeliveryAt: day(20).toISOString() }],
    ['a blank client reference', { clientReference: '   ' }],
  ])('given %s, responds 400 and saves nothing', async (_case, change) => {
    await post({ ...(await body()), ...change }, 400);

    expect((await list()).total).toBe(0);
  });

  it.each(OTHERS)('refuses %s with 403', async (role) => {
    await post(await body(), 403, role);
  });

  it('shows the new order on the next read of a list already read', async () => {
    expect(await codes()).toEqual([]);

    const res = await post(await body(), 201);

    expect(await codes()).toEqual([`ORD-${res.body.id}`]);
  });
});

describe('when an order is fulfilled', () => {
  const NOW = '2026-11-17T20:00:00.000Z';
  const setStatus = async (id: number, status: string, reason?: string) =>
    (await api().patch(`/orders/${id}`).set(await as()).send({ status, reason }).expect(200)).body;

  it('has no fulfilled date until then', async () => {
    const { client } = await maple();
    const order = await createOrder(client.id);

    expect((await api().get(`/orders/${order.id}`).set(await as()).expect(200)).body.fulfilledAt).toBeNull();
  });

  it('records when it was fulfilled, and keeps that if it is saved as fulfilled again', async () => {
    const { client } = await maple();
    const order = await createOrder(client.id);

    expect(await setStatus(order.id, 'fulfilled')).toMatchObject({ status: 'fulfilled', fulfilledAt: NOW });
    vi.setSystemTime(new Date('2026-11-18T20:00:00.000Z'));
    expect(await setStatus(order.id, 'fulfilled')).toMatchObject({ fulfilledAt: NOW });
  });

  it('keeps the fulfilled date when the order is then closed or flagged', async () => {
    const { client } = await maple();
    const order = await createOrder(client.id);
    await setStatus(order.id, 'fulfilled');

    expect(await setStatus(order.id, 'closed')).toMatchObject({ fulfilledAt: NOW });
    expect(await setStatus(order.id, 'flagged')).toMatchObject({ fulfilledAt: NOW });
  });

  it('refuses to have the date set directly', async () => {
    const { client } = await maple();
    const order = await createOrder(client.id);

    await api().patch(`/orders/${order.id}`).set(await as()).send({ fulfilledAt: NOW }).expect(400);
  });
});

describe('reopening a fulfilled order', () => {
  const fulfilled = async () => {
    const { client } = await maple();
    return createOrder(client.id, { status: 'fulfilled', fulfilledAt: new Date('2026-11-16T12:00:00Z') });
  };
  const patch = async (id: number, change: object, status: number) =>
    api().patch(`/orders/${id}`).set(await as()).send(change).expect(status);
  const entries = () => db.select().from(statusChangeLog).where(eq(statusChangeLog.entityType, 'order'));

  it.each(['open', 'in progress'])('needs a reason, for the audit log, to go back to %s', async (status) => {
    const order = await fulfilled();

    await patch(order.id, { status }, 400);
    await patch(order.id, { status, reason: '   ' }, 400);
    await patch(order.id, { status, reason: 'x'.repeat(101) }, 400);
    const [unchanged] = await db.select().from(orders).where(eq(orders.id, order.id));
    expect(unchanged.status).toBe('fulfilled');
    expect(await entries()).toEqual([]);

    const res = await patch(order.id, { status, reason: 'Delivered to the wrong store' }, 200);

    expect(res.body).toMatchObject({ status, fulfilledAt: null });
    expect(await entries()).toMatchObject([{ action: 'update', entityId: String(order.id), reason: 'Delivered to the wrong store' }]);
  });

  it('keeps the reason in the log and nowhere on the order', async () => {
    const order = await fulfilled();

    const res = await patch(order.id, { status: 'open', reason: 'Counted wrong' }, 200);

    expect(JSON.stringify(res.body)).not.toContain('Counted wrong');
  });

  it('needs none to flag it or close it, or to move any other order between statuses', async () => {
    const order = await fulfilled();
    await patch(order.id, { status: 'flagged' }, 200);
    const other = await createOrder((await createClient()).id, { status: 'in progress' });

    await patch(other.id, { status: 'open' }, 200);
    await patch(other.id, { status: 'in progress' }, 200);
  });

  it('logs a reason given for any other change too', async () => {
    const { client } = await maple();
    const order = await createOrder(client.id);

    await patch(order.id, { status: 'flagged', reason: 'Port called' }, 200);

    expect(await entries()).toMatchObject([{ reason: 'Port called' }]);
  });

  it('is not an edit by itself', async () => {
    const order = await fulfilled();

    await patch(order.id, { reason: 'Because' }, 400);
  });
});

describe('delivery times', () => {
  const body = async (requestedDeliveryAt: string) => {
    const { client, address, item } = await maple();
    return { clientId: client.id, deliveryAddressId: address.id, requestedDeliveryAt, items: [{ itemId: item.id, quantity: 1 }] };
  };
  const post = async (payload: object, status: number) => api().post('/orders').set(await as()).send(payload).expect(status);

  it('keeps the exact moment sent, whatever offset it came with', async () => {
    const res = await post(await body('2026-11-19T14:30:00-08:00'), 201);

    expect(res.body.requestedDeliveryAt).toBe('2026-11-19T22:30:00.000Z');
    expect((await list()).data[0].requestedDeliveryAt).toBe('2026-11-19T22:30:00.000Z');
  });

  it.each([
    ['a date with no time', '2026-11-19'],
    ['a time with no offset', '2026-11-19T14:30:00'],
    ['text that is not a time', 'tomorrow'],
  ])('refuses %s for the requested delivery', async (_case, value) => {
    await post(await body(value), 400);

    expect((await list()).total).toBe(0);
  });

  it('sets an estimate to the minute, and refuses one with no offset', async () => {
    const { client } = await maple();
    const order = await createOrder(client.id);
    const patch = async (estimatedDeliveryAt: string, status: number, role: Role = 'Dispatcher') =>
      api().patch(`/orders/${order.id}`).set(await as(role)).send({ estimatedDeliveryAt }).expect(status);

    expect((await patch('2026-11-21T09:15:00+09:00', 200)).body.estimatedDeliveryAt).toBe('2026-11-21T00:15:00.000Z');
    await patch('2026-11-22', 400);
    await patch('2026-11-22T09:15:00', 400);
  });

  it('puts orders wanted the same day in order of their time', async () => {
    const client = await createClient();
    const afternoon = await createOrder(client.id, { requestedDeliveryAt: new Date('2026-11-10T21:00:00Z') });
    const morning = await createOrder(client.id, { requestedDeliveryAt: new Date('2026-11-10T16:00:00Z') });

    expect(await codes()).toEqual([`ORD-${morning.id}`, `ORD-${afternoon.id}`]);
  });
});

describe('changing an order', () => {
  const patch = async (id: number, change: object, status: number, role: Role = 'Customer Service') =>
    api().patch(`/orders/${id}`).set(await as(role)).send(change).expect(status);

  it('changes the status, note, requested delivery and client reference', async () => {
    const { client } = await maple();
    const order = await createOrder(client.id);

    const res = await patch(order.id, {
      status: 'flagged',
      notes: 'Held at the port.',
      requestedDeliveryAt: day(25).toISOString(),
      clientReference: 'NEW-REF',
    }, 200);

    expect(res.body).toMatchObject({ status: 'flagged', notes: 'Held at the port.', requestedDeliveryAt: day(25).toISOString(), clientReference: 'NEW-REF' });
  });

  it.each([
    ['the client', { clientId: 'x' }],
    ['the address', { deliveryAddressId: 'x' }],
    ['the items', { items: [] }],
    ['an unknown status', { status: 'delayed' }],
  ])('refuses %s', async (_case, change) => {
    const { client } = await maple();
    const order = await createOrder(client.id);

    await patch(order.id, change, 400);
  });

  it.each(ESTIMATORS)('lets %s set and clear the estimated delivery', async (role) => {
    const { client } = await maple();
    const order = await createOrder(client.id);

    const set = await patch(order.id, { estimatedDeliveryAt: day(21).toISOString() }, 200, role);
    expect(set.body.estimatedDeliveryAt).toBe(day(21).toISOString());
    const cleared = await patch(order.id, { estimatedDeliveryAt: null }, 200, role);
    expect(cleared.body.estimatedDeliveryAt).toBeNull();
  });

  it('refuses Customer Service the estimated delivery, though not the rest of the same edit', async () => {
    const { client } = await maple();
    const order = await createOrder(client.id);

    await patch(order.id, { estimatedDeliveryAt: day(21).toISOString() }, 403);
    await patch(order.id, { notes: 'Called the client.' }, 200);
    await patch(order.id, { notes: 'Again', estimatedDeliveryAt: day(21).toISOString() }, 403);

    const [saved] = await db.select().from(orders).where(eq(orders.id, order.id));
    expect(saved).toMatchObject({ notes: 'Called the client.', estimatedDeliveryAt: null });
  });

  it('shows a status changed outside Pacer at once, and other details after 24 hours', async () => {
    const { client } = await maple();
    const order = await createOrder(client.id, { notes: 'Before' });
    await list();

    await db.update(orders).set({ status: 'flagged', notes: 'After' }).where(eq(orders.id, order.id));
    vi.setSystemTime(Date.now() + 24 * 3_600_000 - 60_000);
    expect((await list()).data[0]).toMatchObject({ status: 'flagged', notes: 'Before' });

    vi.setSystemTime(Date.now() + 60_000);
    expect((await list()).data[0]).toMatchObject({ notes: 'After' });
  });

  it('shows a shipment added outside Pacer at once', async () => {
    const { client, item } = await maple();
    const order = await createOrder(client.id);
    expect((await list()).data[0]).toMatchObject({ shipmentsShipped: 0, shipmentsTotal: 0 });

    await createShipmentFor(order, item.id, { sentAt: day(16) });

    expect((await list()).data[0]).toMatchObject({ shipmentsShipped: 1, shipmentsTotal: 1 });
  });
});

describe('what the lists show of other records', () => {
  it('shows a renamed client, a changed address and a renamed item at once, though orders are cached', async () => {
    const { client, address, item } = await maple();
    const order = await createOrder(client.id, { deliveryAddressId: address.id });
    await createOrderItem(order.id, item.id, 2);
    const manager = (await signedIn({ roles: ['Operations Management'] })).header;
    const details = async () => (await api().get(`/orders/${order.id}`).set(manager).expect(200)).body;
    expect((await list()).data[0].client).toBe('Maple & Birch Retail');
    expect((await details()).items[0].name).toBe('Oak side table');

    await api().patch(`/clients/${client.id}`).set(manager).send({ name: 'Maple Retail' }).expect(200);
    await api().patch(`/shipping-addresses/${address.id}`).set(manager).send({ nickname: 'Store 15' }).expect(200);
    await api().patch(`/items/${item.id}`).set(manager).send({ name: 'Walnut side table' }).expect(200);

    expect((await list()).data[0]).toMatchObject({ client: 'Maple Retail', destination: { nickname: 'Store 15' } });
    expect((await details()).items[0].name).toBe('Walnut side table');
  });

  it('shows the order details cached for 24 hours, but its status and shipments as they are now', async () => {
    const { client, item } = await maple();
    const order = await createOrder(client.id, { notes: 'Before' });
    const header = await as();
    const details = async () => (await api().get(`/orders/${order.id}`).set(header).expect(200)).body;
    await details();

    await db.update(orders).set({ status: 'flagged', notes: 'After' }).where(eq(orders.id, order.id));
    await createShipmentFor(order, item.id);
    const now = await details();

    expect(now).toMatchObject({ status: 'flagged', notes: 'Before' });
    expect(now.shipments).toHaveLength(1);
  });

  it('does not cache searches, filters or the needs attention list', async () => {
    const { client } = await maple();
    const order = await createOrder(client.id, { status: 'open' });
    const header = await as();
    expect(await codes({ filter: 'flagged' })).toEqual([]);
    expect((await api().get('/orders/attention').set(header).expect(200)).body).toEqual([]);

    await db.update(orders).set({ status: 'flagged' }).where(eq(orders.id, order.id));

    expect(await codes({ filter: 'flagged' })).toEqual([`ORD-${order.id}`]);
    expect((await api().get('/orders/attention').set(header).expect(200)).body).toHaveLength(1);
  });
});

describe('deleting an order', () => {
  it('needs a reason, and saves it in the log', async () => {
    const { client } = await maple();
    const order = await createOrder(client.id);
    const header = await as();

    await api().delete(`/orders/${order.id}`).set(header).expect(400);
    await api().delete(`/orders/${order.id}`).set(header).send({ reason: '   ' }).expect(400);
    await api().delete(`/orders/${order.id}`).set(header).send({ reason: 'x'.repeat(101) }).expect(400);
    expect((await list()).total).toBe(1);

    await api().delete(`/orders/${order.id}`).set(header).send({ reason: 'Entered for the wrong client' }).expect(204);

    expect((await list()).total).toBe(0);
    const [entry] = await db.select().from(statusChangeLog).where(eq(statusChangeLog.action, 'delete'));
    expect(entry).toMatchObject({ entityType: 'order', entityId: String(order.id), reason: 'Entered for the wrong client' });
  });
});
