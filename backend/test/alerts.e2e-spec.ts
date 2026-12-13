/** The nav alerts: how many records need attention on Financials, Shipments and Orders, for the pages a user may open. */
import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { carrierInvoices, invoices, orders, shipments } from '../src/db/schema.js';
import {
  closeDatabase,
  createCarrier,
  createCarrierInvoice,
  createClient,
  createInvoiceFor,
  createItem,
  createOrder,
  createShipmentFor,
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
  // Only the clock is faked, so a deadline can be just past or just ahead.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-17T20:00:00.000Z'));
  await resetDatabase();
});
afterEach(() => vi.useRealTimers());

/** The pages each role may open, written out here so the spec states the rule independently of the code. */
const PAGES: Record<Role, string[]> = {
  'Operations Management': ['financials', 'shipments', 'orders'],
  'Accounting Operations': ['financials', 'shipments', 'orders'],
  'Accounting Management': ['financials', 'shipments', 'orders'],
  Dispatcher: ['shipments', 'orders'],
  'Customer Service': ['shipments', 'orders'],
  'Warehouse Management': ['shipments'],
  Warehouse: ['shipments'],
};

const alerts = async (role: Role = 'Operations Management') => {
  const { header } = await signedIn({ roles: [role] });
  return (await api().get('/alerts').set(header).expect(200)).body;
};
const day = (n: number) => new Date(Date.now() + n * 24 * 3_600_000);

/** A client with one order and one item, which shipments and invoices hang from. */
async function scene() {
  const client = await createClient();
  const item = await createItem(client.id);
  const order = await createOrder(client.id);
  return { client, item, order };
}

describe('who gets which alerts', () => {
  it.each(ROLES)('gives %s only the pages it may open', async (role) => {
    const body = await alerts(role);

    expect(Object.keys(body).sort()).toEqual([...PAGES[role]].sort());
  });

  it('is refused without a session', async () => {
    await api().get('/alerts').expect(401);
  });

  it('starts at nothing needing attention', async () => {
    expect(await alerts()).toEqual({ financials: 0, shipments: 0, orders: 0 });
  });
});

describe('Shipments', () => {
  it('counts the delayed and the flagged, and no other status', async () => {
    const { order, item } = await scene();
    for (const status of ['pending', 'incoming', 'in transit', 'arrived', 'delivered'] as const) await createShipmentFor(order, item.id, { status });
    expect((await alerts()).shipments).toBe(0);

    await createShipmentFor(order, item.id, { status: 'delayed' });
    await createShipmentFor(order, item.id, { status: 'flagged' });

    expect((await alerts()).shipments).toBe(2);
  });

  it('leaves out a deleted shipment', async () => {
    const { order, item } = await scene();
    await createShipmentFor(order, item.id, { status: 'delayed', deletedAt: new Date() });

    expect((await alerts()).shipments).toBe(0);
  });
});

describe('Orders', () => {
  it('counts the flagged, and no other status', async () => {
    const { client } = await scene();
    for (const status of ['open', 'in progress', 'closed', 'fulfilled'] as const) await createOrder(client.id, { status });
    expect((await alerts()).orders).toBe(0);

    await createOrder(client.id, { status: 'flagged' });
    await createOrder(client.id, { status: 'flagged' });

    expect((await alerts()).orders).toBe(2);
  });

  it('leaves out a deleted order', async () => {
    const { client } = await scene();
    await createOrder(client.id, { status: 'flagged', deletedAt: new Date() });

    expect((await alerts()).orders).toBe(0);
  });
});

describe('Financials', () => {
  async function invoicesFor(n: number) {
    const { client } = await scene();
    return Promise.all(Array.from({ length: n }, async () => createOrder(client.id)));
  }

  it.each(['flagged', 'blocked', 'disputed'] as const)('counts a client invoice that is %s', async (status) => {
    const [order] = await invoicesFor(1);
    await createInvoiceFor(order, { status, deadline: day(10) });

    expect((await alerts()).financials).toBe(1);
  });

  it.each(['flagged', 'blocked', 'disputed'] as const)('counts a carrier invoice that is %s', async (status) => {
    const carrier = await createCarrier();
    await createCarrierInvoice(carrier.id, { status, deadline: day(10) });

    expect((await alerts()).financials).toBe(1);
  });

  it('counts an overdue invoice of either kind, with any status but paid', async () => {
    const [order] = await invoicesFor(1);
    await createInvoiceFor(order, { status: 'sent', deadline: day(-1) });
    await createCarrierInvoice((await createCarrier()).id, { status: 'unprocessed', deadline: day(-1) });

    expect((await alerts()).financials).toBe(2);
  });

  it('does not count one that is on time, due exactly now, or has a status that needs nothing', async () => {
    const [a, b, c] = await invoicesFor(3);
    await createInvoiceFor(a, { status: 'sent', deadline: day(10) });
    await createInvoiceFor(b, { status: 'drafted', deadline: new Date() });
    await createInvoiceFor(c, { status: 'finalized', deadline: day(1) });
    await createCarrierInvoice((await createCarrier()).id, { status: 'validated', deadline: day(10) });

    expect((await alerts()).financials).toBe(0);
  });

  it('counts an invoice once, though it is overdue and flagged both', async () => {
    const [order] = await invoicesFor(1);
    await createInvoiceFor(order, { status: 'flagged', deadline: day(-30) });

    expect((await alerts()).financials).toBe(1);
  });

  it('leaves out paid invoices, even overdue ones, and deleted ones', async () => {
    const [a, b] = await invoicesFor(2);
    await createInvoiceFor(a, { status: 'paid', deadline: day(-30) });
    await createInvoiceFor(b, { status: 'flagged', deadline: day(10), deletedAt: new Date() });
    const carrier = await createCarrier();
    await createCarrierInvoice(carrier.id, { status: 'paid', deadline: day(-30) });
    await createCarrierInvoice(carrier.id, { status: 'disputed', deadline: day(10), deletedAt: new Date() });

    expect((await alerts()).financials).toBe(0);
  });

  it('counts each kind of record together: client and carrier invoices add up', async () => {
    const [a, b] = await invoicesFor(2);
    await createInvoiceFor(a, { status: 'blocked', deadline: day(10) });
    await createInvoiceFor(b, { status: 'sent', deadline: day(-2) });
    await createCarrierInvoice((await createCarrier()).id, { status: 'flagged', deadline: day(10) });

    expect((await alerts()).financials).toBe(3);
  });
});

describe('what the alerts are not', () => {
  it('shows a change at once, since nothing is cached', async () => {
    const { client, item, order } = await scene();
    const shipment = await createShipmentFor(order, item.id, { status: 'in transit' });
    const flagged = await createOrder(client.id, { status: 'open' });
    const invoice = await createInvoiceFor(order, { status: 'sent', deadline: day(10) });
    const bill = await createCarrierInvoice((await createCarrier()).id, { status: 'validated', deadline: day(10) });
    expect(await alerts()).toEqual({ financials: 0, shipments: 0, orders: 0 });

    await db.update(shipments).set({ status: 'delayed' }).where(eq(shipments.id, shipment.id));
    await db.update(orders).set({ status: 'flagged' }).where(eq(orders.id, flagged.id));
    await db.update(invoices).set({ status: 'disputed' }).where(eq(invoices.id, invoice.id));
    await db.update(carrierInvoices).set({ status: 'blocked' }).where(eq(carrierInvoices.id, bill.id));

    expect(await alerts()).toEqual({ financials: 2, shipments: 1, orders: 1 });

    await db.update(shipments).set({ status: 'delivered' }).where(eq(shipments.id, shipment.id));
    expect((await alerts()).shipments).toBe(0);
  });

  it('agrees with the numbers on each page: the shipments tiles and the orders needing attention', async () => {
    const { client, item, order } = await scene();
    await createShipmentFor(order, item.id, { status: 'delayed' });
    await createShipmentFor(order, item.id, { status: 'flagged' });
    await createOrder(client.id, { status: 'flagged', notes: 'Damaged pallet.' });
    const { header } = await signedIn({ roles: ['Operations Management'] });

    const tiles = (await api().get('/shipments/counts').set(header).expect(200)).body;
    const attention = (await api().get('/orders/attention').set(header).expect(200)).body;
    const body = await alerts();

    expect(body.shipments).toBe(tiles.delayed + tiles.flagged);
    expect(body.orders).toBe(attention.length);
  });

  it('agrees with the Financials tiles when no invoice is in two of them', async () => {
    const { client } = await scene();
    const [a, b, c] = await Promise.all([createOrder(client.id), createOrder(client.id), createOrder(client.id)]);
    await createInvoiceFor(a, { status: 'blocked', deadline: day(10) });
    await createInvoiceFor(b, { status: 'flagged', deadline: day(10) });
    await createInvoiceFor(c, { status: 'sent', deadline: day(-5) });
    await createCarrierInvoice((await createCarrier()).id, { status: 'disputed', deadline: day(10) });
    const { header } = await signedIn({ roles: ['Accounting Operations'] });

    const tiles = (await api().get('/financials/counts').set(header).expect(200)).body;

    expect((await alerts()).financials).toBe(tiles.blocked + tiles.flagged + tiles.disputed + tiles.overdue);
  });
});
