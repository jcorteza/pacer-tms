/** Invoices: the combined Financials list, outgoing invoices generated from an order's carrier costs, and incoming ones tracked. */
import type { INestApplication } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { carrierInvoices, clients, invoiceAdjustments, invoices, shipments, statusChangeLog } from '../src/db/schema.js';
import {
  closeDatabase,
  createCarrier,
  createCarrierInvoice,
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

/** The rules under test, written out here so the spec states them independently. */
const READERS: Role[] = ['Operations Management', 'Accounting Operations', 'Accounting Management'];
const WRITERS: Role[] = ['Accounting Operations', 'Accounting Management'];
const DAY = 24 * 3_600_000;

const as = async (role: Role = 'Accounting Operations') => (await signedIn({ roles: [role] })).header;
const get = async (path: string, role: Role = 'Accounting Operations') => api().get(path).set(await as(role));
const send = async (method: 'post' | 'patch' | 'put' | 'delete', path: string, body: object | undefined, status: number, role: Role = 'Accounting Operations') =>
  api()[method](path).set(await as(role)).send(body).expect(status);
const moment = (offsetDays: number) => new Date(Date.now() + offsetDays * DAY);

/**
 * An order of two shipments of 100 lb and 300 lb, and another order's shipment of 600 lb, all billed by one carrier invoice
 * of $1,000. By weight the first order's share is $400 and the second's $600.
 */
async function scene() {
  const client = await createClient({
    name: 'Maple & Birch Retail',
    billingContact: { name: 'Carla Mendez', email: 'ap@maple.test', phone: '208-555-0111' },
    shippingContact: { name: 'Reid Parker', email: 'reid@maple.test', phone: '208-555-0112' },
  });
  const address = await createShippingAddress(client.id);
  const item = await createItem(client.id);
  const order = await createOrder(client.id, { deliveryAddressId: address.id });
  const other = await createOrder(client.id, { deliveryAddressId: address.id });
  await createOrderItem(order.id, item.id, 4);
  const carrier = await createCarrier({ name: 'Redline Carriers', modes: ['Road FTL'] });
  const bill = await createCarrierInvoice(carrier.id, { invoiceNumber: 'NL-88213', amount: '1000.00', receivedAt: moment(-10), deadline: moment(60) });
  const link = { carrierId: carrier.id, carrierInvoiceId: bill.id };
  const first = await createShipmentFor(order, item.id, { weight: '100.00', ...link });
  const second = await createShipmentFor(order, item.id, { weight: '300.00', ...link });
  const third = await createShipmentFor(other, item.id, { weight: '600.00', ...link });
  return { client, order, other, carrier, bill, item, shipments: [first, second, third] };
}

const create = async (orderId: number, status = 201, role: Role = 'Accounting Operations') => send('post', '/invoices', { orderId }, status, role);
const detail = async (id: number, role: Role = 'Accounting Operations') => (await get(`/invoices/${id}`, role)).body;
const rows = async (query = '', role: Role = 'Accounting Operations') => (await get(`/financials${query}`, role)).body;

describe('who may use Financials', () => {
  it.each(['/financials', '/financials/counts', '/billing-settings', '/invoices', '/carrier-invoices'])('lets %s be read by Operations Management and Accounting', async (path) => {
    for (const role of READERS) expect((await get(path, role)).status).toBe(200);
  });

  it.each(['/financials', '/financials/counts', '/billing-settings', '/invoices', '/carrier-invoices'])('refuses every other role reading %s', async (path) => {
    for (const role of ROLES.filter((r) => !READERS.includes(r))) expect((await get(path, role)).status).toBe(403);
  });

  it('lets only Accounting write: create, change, adjust, log and delete', async () => {
    const { order } = await scene();
    const invoice = (await create(order.id)).body;

    await create(order.id, 403, 'Operations Management');
    await send('patch', `/invoices/${invoice.id}`, { status: 'sent' }, 403, 'Operations Management');
    await send('post', `/invoices/${invoice.id}/adjustments`, { kind: 'charge', description: 'Fee', amount: 5 }, 403, 'Operations Management');
    await send('post', `/invoices/${invoice.id}/communications`, { channel: 'Email', occurredAt: new Date().toISOString(), description: 'Hi' }, 403, 'Operations Management');
    await send('delete', `/invoices/${invoice.id}`, { reason: 'Mistake' }, 403, 'Operations Management');
    await send('post', '/carrier-invoices', { carrierId: 1, invoiceNumber: 'X', amount: 1, deadline: moment(30).toISOString() }, 403, 'Operations Management');
    expect((await detail(invoice.id)).status).toBe('drafted');
  });
});

describe('billing settings', () => {
  it('starts at a markup of 20% and a late fee of 1.5% a month', async () => {
    expect((await get('/billing-settings')).body).toEqual({ markupPercent: '20.00', lateFeeMonthlyPercent: '1.50' });
  });

  it('is changed by Accounting Management only', async () => {
    await send('patch', '/billing-settings', { markupPercent: 25 }, 200, 'Accounting Management');
    expect((await get('/billing-settings')).body.markupPercent).toBe('25.00');

    await send('patch', '/billing-settings', { markupPercent: 30 }, 403, 'Accounting Operations');
    await send('patch', '/billing-settings', { markupPercent: 30 }, 403, 'Operations Management');
    expect((await get('/billing-settings')).body.markupPercent).toBe('25.00');
  });

  it.each([
    ['a negative markup', { markupPercent: -1 }],
    ['a negative late fee', { lateFeeMonthlyPercent: -0.5 }],
    ['text', { markupPercent: 'lots' }],
    ['more than two decimals', { markupPercent: 12.345 }],
    ['another field', { markup: 5 }],
    ['nothing', {}],
  ])('given %s, responds 400 and changes nothing', async (_case, body) => {
    await send('patch', '/billing-settings', body, 400, 'Accounting Management');

    expect((await get('/billing-settings')).body).toEqual({ markupPercent: '20.00', lateFeeMonthlyPercent: '1.50' });
  });

  it('logs the change in the audit log', async () => {
    await send('patch', '/billing-settings', { lateFeeMonthlyPercent: 2 }, 200, 'Accounting Management');

    const entries = await db.select().from(statusChangeLog).where(eq(statusChangeLog.entityType, 'billing-settings'));
    expect(entries).toHaveLength(1);
  });
});

describe('generating an outgoing invoice', () => {
  it("is the order's share of its carrier cost, by shipment weight, plus the markup, as a draft", async () => {
    const { order, other, client } = await scene();

    const res = await create(order.id);
    const second = await create(other.id);

    expect(res.body).toMatchObject({
      kind: 'outgoing',
      number: 'LF-2026-0001',
      status: 'drafted',
      client: { id: client.id, name: 'Maple & Birch Retail' },
      order: { id: order.id, code: `ORD-${order.id}` },
      carrierCost: '400.00',
      markupPercent: '20.00',
      amount: '480.00',
      adjustments: [],
      adjustmentsTotal: '0.00',
      adjustedTotal: '480.00',
      lateFee: null,
      totalDue: '480.00',
      overdue: false,
      sentAt: null,
      paidAt: null,
    });
    expect(second.body).toMatchObject({ number: 'LF-2026-0002', carrierCost: '600.00', amount: '720.00' });
  });

  it('is due 30 days after it is made, to the second', async () => {
    const { order } = await scene();

    const res = await create(order.id);

    expect(res.body.createdAt).toBe('2026-11-17T20:00:00.000Z');
    expect(res.body.deadline).toBe('2026-12-17T20:00:00.000Z');
  });

  it('numbers by year, starting again at 0001 each year, and never reuses a deleted number', async () => {
    const { order, other } = await scene();
    const first = (await create(order.id)).body;
    await send('delete', `/invoices/${first.id}`, { reason: 'Wrong order' }, 204);

    const again = (await create(order.id)).body;
    vi.setSystemTime(new Date('2027-01-05T12:00:00.000Z'));
    const newYear = (await create(other.id)).body;

    expect(again.number).toBe('LF-2026-0002');
    expect(newYear.number).toBe('LF-2027-0001');
  });

  it('uses the markup as it is now, and keeps it when the markup changes later', async () => {
    const { order, other } = await scene();
    await send('patch', '/billing-settings', { markupPercent: 10 }, 200, 'Accounting Management');
    const first = (await create(order.id)).body;
    await send('patch', '/billing-settings', { markupPercent: 50 }, 200, 'Accounting Management');

    expect(first).toMatchObject({ markupPercent: '10.00', amount: '440.00' });
    expect(await detail(first.id)).toMatchObject({ markupPercent: '10.00', amount: '440.00' });
    expect((await create(other.id)).body).toMatchObject({ markupPercent: '50.00', amount: '900.00' });
  });

  it("counts only the carrier invoices that are not deleted, and the order's live shipments", async () => {
    const { order, shipments: all } = await scene();
    await db.update(shipments).set({ deletedAt: new Date() }).where(eq(shipments.id, all[1].id));

    // The invoice's weight is now 100 + 600, so the order's share is 100/700 of $1,000.
    expect((await create(order.id)).body.carrierCost).toBe('142.86');
  });

  it('is refused for an order with no carrier invoice on its shipments, and makes nothing', async () => {
    const { client, item } = await scene();
    const bare = await createOrder(client.id);
    await createShipmentFor(bare, item.id);

    await create(bare.id, 400);

    expect(await db.select().from(invoices)).toHaveLength(0);
  });

  it('is refused for an order that has one, for one that does not exist, and for a bad body', async () => {
    const { order } = await scene();
    await create(order.id);

    await create(order.id, 409);
    await create(999999, 404);
    await send('post', '/invoices', { orderId: 'twelve' }, 400);
    await send('post', '/invoices', { orderId: order.id, amount: 1 }, 400);
    await send('post', '/invoices', {}, 400);
    expect(await db.select().from(invoices)).toHaveLength(1);
  });

  it('allows a new invoice for the order once the old one is deleted', async () => {
    const { order } = await scene();
    const first = (await create(order.id)).body;

    await send('delete', `/invoices/${first.id}`, { reason: 'Wrong order' }, 204);

    await create(order.id);
  });

  it('is logged', async () => {
    const { order } = await scene();
    const { id } = (await create(order.id)).body;

    const [entry] = await db.select().from(statusChangeLog).where(eq(statusChangeLog.entityType, 'invoice'));
    expect(entry).toMatchObject({ entityId: String(id), action: 'create' });
  });
});

describe('an outgoing invoice in full', () => {
  it("names the client's accounting contact, or the contact person when there is none", async () => {
    const { order, other, client } = await scene();
    const withAccounting = (await create(order.id)).body;
    await db.update(clients).set({ billingContact: null }).where(eq(clients.id, client.id));
    const withoutAccounting = (await create(other.id)).body;

    expect(withAccounting.accountingContact).toEqual({ name: 'Carla Mendez', email: 'ap@maple.test', phone: '208-555-0111', source: 'accounting' });
    expect(withoutAccounting.accountingContact).toEqual({ name: 'Reid Parker', email: 'reid@maple.test', phone: '208-555-0112', source: 'contact person' });
  });

  it('is 404 when it does not exist or was deleted', async () => {
    const { order } = await scene();
    const { id } = (await create(order.id)).body;
    await send('delete', `/invoices/${id}`, { reason: 'Wrong order' }, 204);

    expect((await get(`/invoices/${id}`)).status).toBe(404);
    expect((await get('/invoices/999999')).status).toBe(404);
  });
});

describe('adjustments', () => {
  const adjust = async (id: number, body: object, status = 201) => send('post', `/invoices/${id}/adjustments`, body, status);

  it('add charges and discounts, which change the adjusted total and nothing else', async () => {
    const { order } = await scene();
    const { id } = (await create(order.id)).body;

    await adjust(id, { kind: 'charge', description: 'Detention fee', amount: 150 });
    const res = await adjust(id, { kind: 'discount', description: 'Volume discount', amount: 50 });

    expect(res.body).toMatchObject({
      amount: '480.00',
      adjustmentsTotal: '100.00',
      adjustedTotal: '580.00',
      totalDue: '580.00',
    });
    expect(res.body.adjustments).toEqual([
      expect.objectContaining({ kind: 'charge', description: 'Detention fee', amount: '150.00' }),
      expect.objectContaining({ kind: 'discount', description: 'Volume discount', amount: '50.00' }),
    ]);
  });

  it('can be taken off again', async () => {
    const { order } = await scene();
    const { id } = (await create(order.id)).body;
    const [{ id: adjustmentId }] = (await adjust(id, { kind: 'charge', description: 'Detention fee', amount: 150 })).body.adjustments;

    const res = await send('delete', `/invoices/${id}/adjustments/${adjustmentId}`, undefined, 200);

    expect(res.body).toMatchObject({ adjustments: [], adjustedTotal: '480.00' });
    expect(await db.select().from(invoiceAdjustments)).toHaveLength(0);
  });

  it.each([
    ['an unknown kind', { kind: 'refund', description: 'Fee', amount: 5 }],
    ['no description', { kind: 'charge', description: '  ', amount: 5 }],
    ['an amount of zero', { kind: 'charge', description: 'Fee', amount: 0 }],
    ['a negative amount', { kind: 'charge', description: 'Fee', amount: -5 }],
    ['more than two decimals', { kind: 'charge', description: 'Fee', amount: 5.123 }],
    ['another field', { kind: 'charge', description: 'Fee', amount: 5, invoiceId: 2 }],
  ])('given %s, responds 400 and adds nothing', async (_case, body) => {
    const { order } = await scene();
    const { id } = (await create(order.id)).body;

    await adjust(id, body, 400);

    expect(await db.select().from(invoiceAdjustments)).toHaveLength(0);
  });

  it('is refused for an invoice that does not exist, and removing one that is not on the invoice', async () => {
    const { order, other } = await scene();
    const mine = (await create(order.id)).body;
    const theirs = (await create(other.id)).body;
    const [{ id: adjustmentId }] = (await adjust(theirs.id, { kind: 'charge', description: 'Fee', amount: 5 })).body.adjustments;

    await adjust(999999, { kind: 'charge', description: 'Fee', amount: 5 }, 404);
    await send('delete', `/invoices/${mine.id}/adjustments/${adjustmentId}`, undefined, 404);
    await send('delete', `/invoices/${mine.id}/adjustments/999999`, undefined, 404);
  });

  it('show in the list as part of the amount due', async () => {
    const { order } = await scene();
    const { id } = (await create(order.id)).body;

    await adjust(id, { kind: 'charge', description: 'Detention fee', amount: 150 });

    expect((await rows()).data[0]).toMatchObject({ kind: 'outgoing', amount: '630.00' });
  });
});

describe('the late fee', () => {
  async function adjusted() {
    const { order } = await scene();
    const { id } = (await create(order.id)).body;
    await send('post', `/invoices/${id}/adjustments`, { kind: 'charge', description: 'Detention fee', amount: 100 }, 201);
    // $580.00 adjusted, due 2026-12-17T20:00:00Z.
    return id;
  }
  const lateBy = (ms: number) => vi.setSystemTime(new Date('2026-12-17T20:00:00.000Z').getTime() + ms);

  it('has not applied before the deadline, or on it', async () => {
    const id = await adjusted();
    lateBy(-1);
    expect(await detail(id)).toMatchObject({ lateFee: null, totalDue: '580.00', overdue: false });

    lateBy(0);
    expect(await detail(id)).toMatchObject({ lateFee: null, overdue: false });
  });

  it('applies the company’s monthly percentage to the adjusted total once it is late', async () => {
    const id = await adjusted();

    lateBy(1);

    expect(await detail(id)).toMatchObject({
      overdue: true,
      lateFee: { months: 1, percent: '1.50', amount: '8.70' },
      adjustedTotal: '580.00',
      totalDue: '588.70',
    });
  });

  it('applies once for each 30 days, or part of them, that it is late, without compounding', async () => {
    const id = await adjusted();

    lateBy(30 * DAY);
    expect((await detail(id)).lateFee).toMatchObject({ months: 1, amount: '8.70' });
    lateBy(30 * DAY + 1);
    expect((await detail(id)).lateFee).toMatchObject({ months: 2, amount: '17.40' });
    lateBy(95 * DAY);
    expect(await detail(id)).toMatchObject({ lateFee: { months: 4, amount: '34.80' }, totalDue: '614.80' });
  });

  it('follows the percentage the company has now', async () => {
    const id = await adjusted();
    lateBy(DAY);
    await send('patch', '/billing-settings', { lateFeeMonthlyPercent: 2 }, 200, 'Accounting Management');

    expect((await detail(id)).lateFee).toMatchObject({ months: 1, percent: '2.00', amount: '11.60' });
  });

  it('shows in the list as part of the amount due, and counts as overdue', async () => {
    await adjusted();

    lateBy(DAY);

    expect((await rows()).data[0]).toMatchObject({ amount: '588.70', overdue: true });
    expect((await get('/financials/counts')).body.overdue).toBe(1);
  });

  it('stops when the invoice is paid', async () => {
    const id = await adjusted();
    lateBy(DAY);
    await send('patch', `/invoices/${id}`, { status: 'paid' }, 200);

    lateBy(90 * DAY);

    expect(await detail(id)).toMatchObject({ status: 'paid', lateFee: null, overdue: false, totalDue: '580.00' });
  });

  it('keeps going while the invoice is only partly paid', async () => {
    const id = await adjusted();
    await send('patch', `/invoices/${id}`, { status: 'partial payment received' }, 200);

    lateBy(DAY);

    expect((await detail(id)).lateFee).toMatchObject({ months: 1 });
  });
});

describe('changing an outgoing invoice', () => {
  const patch = async (id: number, body: object, status = 200, role: Role = 'Accounting Operations') => send('patch', `/invoices/${id}`, body, status, role);
  async function made() {
    const { order } = await scene();
    return (await create(order.id)).body.id as number;
  }

  it.each(['drafted', 'finalized', 'sent', 'blocked', 'flagged', 'partial payment received', 'disputed', 'paid'])('accepts the status %s', async (status) => {
    const id = await made();

    expect((await patch(id, { status })).body.status).toBe(status);
  });

  it.each(['unprocessed', 'validated', 'created', 'payment received', ''])('refuses the status "%s", which an outgoing invoice does not have', async (status) => {
    const id = await made();

    await patch(id, { status }, 400);

    expect((await detail(id)).status).toBe('drafted');
  });

  it('notes when it was sent and when it was paid, and keeps the first time of each', async () => {
    const id = await made();

    await patch(id, { status: 'sent' });
    expect((await detail(id)).sentAt).toBe('2026-11-17T20:00:00.000Z');
    vi.setSystemTime(new Date('2026-11-20T09:00:00.000Z'));
    await patch(id, { status: 'disputed' });
    await patch(id, { status: 'sent' });
    expect((await detail(id)).sentAt).toBe('2026-11-17T20:00:00.000Z');
    await patch(id, { status: 'paid' });
    expect((await detail(id)).paidAt).toBe('2026-11-20T09:00:00.000Z');
  });

  it('extends the deadline to a later moment, and refuses one that is not later or has no offset', async () => {
    const id = await made();

    expect((await patch(id, { deadline: '2026-12-31T12:00:00-05:00' })).body.deadline).toBe('2026-12-31T17:00:00.000Z');
    await patch(id, { deadline: '2026-12-31T17:00:00Z' }, 400);
    await patch(id, { deadline: '2026-12-01T12:00:00Z' }, 400);
    await patch(id, { deadline: '2027-01-15' }, 400);
    expect((await detail(id)).deadline).toBe('2026-12-31T17:00:00.000Z');
  });

  it.each([
    ['nothing', {}],
    ['the amount, which is calculated', { amount: 1 }],
    ['the markup', { markupPercent: 1 }],
    ['the number', { number: 'LF-1' }],
    ['the order', { orderId: 2 }],
  ])('given %s, responds 400 and changes nothing', async (_case, body) => {
    const id = await made();

    await patch(id, body, 400);

    expect(await detail(id)).toMatchObject({ amount: '480.00', status: 'drafted' });
  });

  it('is 404 for one that does not exist', async () => {
    await patch(999999, { status: 'sent' }, 404);
  });

  it('is logged, and shows on the next read of the list and the details', async () => {
    const id = await made();
    expect((await rows()).data[0].status).toBe('drafted');
    await detail(id);

    await patch(id, { status: 'flagged' });

    expect((await rows()).data[0].status).toBe('flagged');
    expect((await detail(id)).status).toBe('flagged');
    expect(await db.select().from(statusChangeLog).where(and(eq(statusChangeLog.entityType, 'invoice'), eq(statusChangeLog.action, 'update')))).toHaveLength(1);
  });
});

describe('notes on an invoice', () => {
  /** Notes say why an invoice has the status it has; they are not the communication log. */
  async function made() {
    const { order } = await scene();
    return (await create(order.id)).body.id as number;
  }
  const patch = async (id: number, body: object, status = 200) => send('patch', `/invoices/${id}`, body, status);

  it('start empty, can be written with a status change, and can be cleared', async () => {
    const id = await made();
    expect((await detail(id)).notes).toBeNull();

    const res = await patch(id, { status: 'blocked', notes: 'Waiting for the carrier’s invoice to be validated.' });

    expect(res.body).toMatchObject({ status: 'blocked', notes: 'Waiting for the carrier’s invoice to be validated.' });
    expect((await patch(id, { notes: null })).body.notes).toBeNull();
  });

  it('are saved trimmed, and refused when blank or not text', async () => {
    const id = await made();

    expect((await patch(id, { notes: '  Held for review.  ' })).body.notes).toBe('Held for review.');
    await patch(id, { notes: '   ' }, 400);
    await patch(id, { notes: 5 }, 400);
    expect((await detail(id)).notes).toBe('Held for review.');
  });

  it('are separate from the communications', async () => {
    const id = await made();
    await patch(id, { notes: 'Held for review.' });

    expect((await detail(id)).communications).toEqual([]);
  });

  it('are changed by Accounting only', async () => {
    const id = await made();

    await patch(id, { notes: 'x' }, 200);
    await send('patch', `/invoices/${id}`, { notes: 'x' }, 403, 'Operations Management');
  });
});

describe('communications', () => {
  async function made() {
    const { order } = await scene();
    return (await create(order.id)).body.id as number;
  }
  const log = async (id: number, body: object, status = 201) => send('post', `/invoices/${id}/communications`, body, status);

  it('are logged with their channel, date, description and who logged them, newest first', async () => {
    const id = await made();
    const { header } = await signedIn({ roles: ['Accounting Operations'], firstName: 'Josephine', lastName: 'Cortez' });
    const post = (body: object) => api().post(`/invoices/${id}/communications`).set(header).send(body).expect(201);

    await post({ channel: 'Phone', occurredAt: '2026-11-13T17:00:00Z', description: 'Left a voicemail.' });
    const res = await post({ channel: 'Email', occurredAt: '2026-11-14T17:00:00Z', description: 'Asked for a PO number.' });

    expect(res.body.communications).toEqual([
      expect.objectContaining({ channel: 'Email', occurredAt: '2026-11-14T17:00:00.000Z', description: 'Asked for a PO number.', by: 'Josephine Cortez' }),
      expect.objectContaining({ channel: 'Phone', description: 'Left a voicemail.', by: 'Josephine Cortez' }),
    ]);
    expect((await detail(id)).communications).toHaveLength(2);
  });

  it.each([
    ['an unknown channel', { channel: 'Carrier pigeon', occurredAt: '2026-11-13T17:00:00Z', description: 'Hi' }],
    ['no description', { channel: 'Email', occurredAt: '2026-11-13T17:00:00Z', description: '  ' }],
    ['a channel that was a portal', { channel: 'Portal message', occurredAt: '2026-11-13T17:00:00Z', description: 'Hi' }],
    ['the old name for the description', { channel: 'Email', occurredAt: '2026-11-13T17:00:00Z', note: 'Hi' }],
    ['a date with no time or offset', { channel: 'Email', occurredAt: '2026-11-13', description: 'Hi' }],
    ['another field', { channel: 'Email', occurredAt: '2026-11-13T17:00:00Z', description: 'Hi', userId: 'x' }],
  ])('given %s, responds 400 and logs nothing', async (_case, body) => {
    const id = await made();

    await log(id, body, 400);

    expect((await detail(id)).communications).toEqual([]);
  });

  it('is refused for an invoice that does not exist', async () => {
    await log(999999, { channel: 'Email', occurredAt: '2026-11-13T17:00:00Z', description: 'Hi' }, 404);
  });
});

describe('incoming invoices', () => {
  const body = (carrierId: number, over: object = {}) => ({ carrierId, invoiceNumber: 'NL-88213', amount: 4812.4, deadline: moment(20).toISOString(), ...over });
  const make = async (over: object = {}, status = 201, role: Role = 'Accounting Operations') => {
    const carrier = await createCarrier({ name: 'Northline Haulage', accountingContactName: 'Alicia Brandt', accountingContactEmail: 'ap@northline.example', accountingContactPhone: '(555) 014-2290' });
    return send('post', '/carrier-invoices', body(carrier.id, over), status, role);
  };

  it('are typed in by Accounting: carrier, number, amount and deadline, unprocessed, received now', async () => {
    const res = await make();

    expect(res.body).toMatchObject({
      kind: 'incoming',
      invoiceNumber: 'NL-88213',
      status: 'unprocessed',
      amount: '4812.40',
      receivedAt: '2026-11-17T20:00:00.000Z',
      deadline: moment(20).toISOString(),
      carrier: { name: 'Northline Haulage' },
      accountingContact: { name: 'Alicia Brandt', email: 'ap@northline.example', phone: '(555) 014-2290', source: 'accounting' },
      shipments: [],
      overdue: false,
    });
  });

  it("uses the carrier's contact when it has no accounting contact", async () => {
    const carrier = await createCarrier({ name: 'Plain', contactName: 'Casey', contactEmail: 'casey@carrier.test', contactPhone: '555-0102' });

    const res = await send('post', '/carrier-invoices', body(carrier.id), 201);

    expect(res.body.accountingContact).toEqual({ name: 'Casey', email: 'casey@carrier.test', phone: '555-0102', source: 'contact person' });
  });

  it.each(WRITERS)('lets %s add one', async (role) => {
    await make({}, 201, role);
  });

  it.each([
    ['an unknown carrier', { carrierId: 999999 }, 400],
    ['a blank number', { invoiceNumber: '  ' }, 400],
    ['a negative amount', { amount: -1 }, 400],
    ['text for an amount', { amount: 'lots' }, 400],
    ['a deadline with no time', { deadline: '2027-01-01' }, 400],
    ['a status of its own', { status: 'paid' }, 400],
  ])('given %s, responds %i and adds nothing', async (_case, over, status) => {
    await make(over, status);

    expect(await db.select().from(carrierInvoices)).toHaveLength(0);
  });

  it('refuses a number the carrier has already sent, ignoring case, but not another carrier’s', async () => {
    const carrier = await createCarrier();
    await send('post', '/carrier-invoices', body(carrier.id), 201);

    await send('post', '/carrier-invoices', body(carrier.id, { invoiceNumber: 'nl-88213' }), 409);
    await send('post', '/carrier-invoices', body((await createCarrier({ name: 'Other' })).id), 201);
  });

  describe('changing one', () => {
    const patch = async (id: number, change: object, status = 200, role: Role = 'Accounting Operations') => send('patch', `/carrier-invoices/${id}`, change, status, role);

    it('takes notes on why it has its status, which can be cleared, and refuses blank ones', async () => {
      const { id } = (await make()).body;
      expect((await get(`/carrier-invoices/${id}`)).body.notes).toBeNull();

      const res = await patch(id, { status: 'disputed', notes: 'Fuel surcharge is above the contract rate.' });

      expect(res.body).toMatchObject({ status: 'disputed', notes: 'Fuel surcharge is above the contract rate.' });
      await patch(id, { notes: '  ' }, 400);
      expect((await patch(id, { notes: null })).body.notes).toBeNull();
    });

    it.each(['unprocessed', 'blocked', 'flagged', 'validated', 'disputed', 'paid'])('accepts the status %s', async (status) => {
      const { id } = (await make()).body;

      expect((await patch(id, { status })).body.status).toBe(status);
    });

    it.each(['drafted', 'sent', 'processed', 'partial payment received'])('refuses the status %s, which an incoming invoice does not have', async (status) => {
      const { id } = (await make()).body;

      await patch(id, { status }, 400);
    });

    it('lets the amount be corrected later, but only with a reason for the audit log', async () => {
      const { id } = (await make()).body;

      await patch(id, { amount: 4500 }, 400);
      await patch(id, { amount: 4500, reason: '  ' }, 400);
      const res = await patch(id, { amount: 4500, reason: 'Fuel surcharge corrected on line 3' });

      expect(res.body.amount).toBe('4500.00');
      const entries = await db.select().from(statusChangeLog).where(eq(statusChangeLog.entityType, 'carrier-invoice'));
      expect(entries.map((entry) => entry.reason)).toContain('Fuel surcharge corrected on line 3');
    });

    it('needs no reason for the same amount, the status or the deadline', async () => {
      const { id } = (await make()).body;

      await patch(id, { amount: 4812.4 });
      await patch(id, { status: 'flagged' });
      expect((await patch(id, { deadline: moment(40).toISOString() })).body.deadline).toBe(moment(40).toISOString());
    });

    it.each([
      ['a reason on its own', { reason: 'Because' }],
      ['a reason over 100 characters', { amount: 1, reason: 'x'.repeat(101) }],
      ['the carrier', { carrierId: 2 }],
      ['the number', { invoiceNumber: 'NL-1' }],
      ['nothing', {}],
    ])('given %s, responds 400 and changes nothing', async (_case, change) => {
      const { id } = (await make()).body;

      await patch(id, change, 400);

      expect((await get(`/carrier-invoices/${id}`)).body).toMatchObject({ amount: '4812.40', invoiceNumber: 'NL-88213' });
    });

    it('shows on the next read of the list', async () => {
      const { id } = (await make()).body;
      expect((await rows()).data[0].amount).toBe('4812.40');

      await patch(id, { amount: 100, reason: 'Corrected' });

      expect((await rows()).data[0].amount).toBe('100.00');
    });
  });

  it('name the shipments they bill, each with its order, once those are linked', async () => {
    const { bill, shipments: all } = await scene();

    const res = (await get(`/carrier-invoices/${bill.id}`)).body;

    expect(res.shipments.map((s: { code: string }) => s.code).sort()).toEqual(all.map((s) => `ORD-${s.orderId}-${s.id}`).sort());
  });
});

describe('deleting an invoice', () => {
  it('needs a reason, for the audit log, whichever kind it is', async () => {
    const { order, bill } = await scene();
    const { id } = (await create(order.id)).body;

    for (const path of [`/invoices/${id}`, `/carrier-invoices/${bill.id}`]) {
      await send('delete', path, undefined, 400);
      await send('delete', path, { reason: '   ' }, 400);
      await send('delete', path, { reason: 'x'.repeat(101) }, 400);
      await send('delete', path, { reason: 'Entered twice' }, 204);
    }

    const entries = await db.select().from(statusChangeLog).where(eq(statusChangeLog.action, 'delete'));
    expect(entries.map((entry) => `${entry.entityType}: ${entry.reason}`).sort((a, b) => a.localeCompare(b))).toEqual([
      'carrier-invoice: Entered twice',
      'invoice: Entered twice',
    ]);
    expect((await rows()).data).toEqual([]);
  });
});

describe('the Financials list', () => {
  /** Outgoing and incoming invoices to list: dated a day apart, newest last made. */
  async function populated() {
    const { order, other, carrier, bill } = await scene();
    const incoming = await createCarrierInvoice(carrier.id, { invoiceNumber: 'PRRF-5521', amount: '2840.00', receivedAt: moment(-3), deadline: moment(27), status: 'unprocessed' });
    const outgoing = (await create(order.id)).body;
    vi.setSystemTime(moment(1));
    const outgoing2 = (await create(other.id)).body;
    return { order, other, carrier, bill, incoming, outgoing, outgoing2 };
  }

  it('lists both kinds, each with its number, company, reference, status, date, deadline and amount', async () => {
    const { order, incoming, outgoing, bill, carrier } = await populated();

    const { data } = await rows();

    const out = data.find((row: { id: number; kind: string }) => row.kind === 'outgoing' && row.id === outgoing.id);
    expect(out).toMatchObject({
      key: `outgoing-${outgoing.id}`,
      number: 'LF-2026-0001',
      company: 'Maple & Birch Retail',
      reference: [{ kind: 'order', id: order.id, code: `ORD-${order.id}` }],
      status: 'drafted',
      date: '2026-11-17T20:00:00.000Z',
      deadline: '2026-12-17T20:00:00.000Z',
      amount: '480.00',
      overdue: false,
    });
    const inc = data.find((row: { id: number; kind: string }) => row.kind === 'incoming' && row.id === incoming.id);
    expect(inc).toMatchObject({ key: `incoming-${incoming.id}`, number: 'PRRF-5521', company: carrier.name, reference: [], status: 'unprocessed', amount: '2840.00' });
    const billed = data.find((row: { id: number; kind: string }) => row.kind === 'incoming' && row.id === bill.id);
    expect(billed.reference).toHaveLength(3);
    expect(billed.reference[0]).toMatchObject({ kind: 'shipment', code: expect.stringMatching(/^ORD-\d+-\d+$/) });
  });

  it('comes newest first, ten to a page, with the total', async () => {
    await scene();
    const carrier = await createCarrier({ name: 'Many Carriers' });
    for (let n = 0; n < 11; n++) await createCarrierInvoice(carrier.id, { receivedAt: moment(-n), invoiceNumber: `N-${n}` });

    const first = await rows();
    const second = await rows('?page=2');

    expect(first).toMatchObject({ page: 1, pageSize: 10, total: 12, totalPages: 2 });
    expect(first.data[0].number).toBe('N-0');
    expect(second.data).toHaveLength(2);
  });

  it('leaves out paid invoices, and deleted ones, as it never fetches them', async () => {
    const { outgoing, incoming } = await populated();
    await send('patch', `/invoices/${outgoing.id}`, { status: 'paid' }, 200);
    await send('patch', `/carrier-invoices/${incoming.id}`, { status: 'paid' }, 200);
    await createCarrierInvoice((await createCarrier({ name: 'Gone' })).id, { deletedAt: new Date() });

    const { data, total } = await rows();

    expect(data.map((row: { key: string }) => row.key)).not.toContain(`outgoing-${outgoing.id}`);
    expect(data.every((row: { status: string }) => row.status !== 'paid')).toBe(true);
    expect(total).toBe(2);
  });

  it('filters by direction, by status, by company, and by overdue, in any combination', async () => {
    const { outgoing, incoming, bill } = await populated();
    await send('patch', `/invoices/${outgoing.id}`, { status: 'blocked' }, 200);
    await send('patch', `/carrier-invoices/${bill.id}`, { status: 'blocked' }, 200);
    await db.update(carrierInvoices).set({ deadline: moment(-1) }).where(eq(carrierInvoices.id, incoming.id));
    const ids = async (query: string) => (await rows(query)).data.map((row: { kind: string; number: string }) => `${row.kind}:${row.number}`).sort();

    expect(await ids('?direction=incoming')).toEqual(['incoming:NL-88213', 'incoming:PRRF-5521']);
    expect(await ids('?direction=outgoing')).toEqual(['outgoing:LF-2026-0001', 'outgoing:LF-2026-0002']);
    expect(await ids('?status=blocked')).toEqual(['incoming:NL-88213', 'outgoing:LF-2026-0001']);
    expect(await ids('?status=blocked&direction=outgoing')).toEqual(['outgoing:LF-2026-0001']);
    expect(await ids('?company=maple')).toEqual(['outgoing:LF-2026-0001', 'outgoing:LF-2026-0002']);
    expect(await ids('?company=BIRCH retail&direction=outgoing')).toEqual(['outgoing:LF-2026-0001', 'outgoing:LF-2026-0002']);
    expect(await ids('?overdue=true')).toEqual(['incoming:PRRF-5521']);
    expect(await ids('?company=nobody')).toEqual([]);
  });

  it.each(['direction=sideways', 'status=lost', 'overdue=maybe', 'page=0'])('refuses the query %s with 400', async (query) => {
    expect((await get(`/financials?${query}`)).status).toBe(400);
  });

  it('counts the blocked, flagged, disputed and overdue, following direction and company but not status', async () => {
    const { outgoing, outgoing2, incoming, bill } = await populated();
    await send('patch', `/invoices/${outgoing.id}`, { status: 'blocked' }, 200);
    await send('patch', `/invoices/${outgoing2.id}`, { status: 'disputed' }, 200);
    await send('patch', `/carrier-invoices/${bill.id}`, { status: 'blocked' }, 200);
    await send('patch', `/carrier-invoices/${incoming.id}`, { status: 'flagged' }, 200);
    await db.update(carrierInvoices).set({ deadline: moment(-1) }).where(eq(carrierInvoices.id, incoming.id));

    expect((await get('/financials/counts')).body).toEqual({ blocked: 2, flagged: 1, disputed: 1, overdue: 1 });
    expect((await get('/financials/counts?direction=outgoing')).body).toEqual({ blocked: 1, flagged: 0, disputed: 1, overdue: 0 });
    expect((await get('/financials/counts?direction=incoming&company=northline')).body).toEqual({ blocked: 0, flagged: 0, disputed: 0, overdue: 0 });
    expect((await get('/financials/counts?status=blocked')).status).toBe(400);
  });

  it('does not count paid invoices as blocked, flagged, disputed or overdue', async () => {
    const { incoming } = await populated();
    await db.update(carrierInvoices).set({ status: 'paid', deadline: moment(-5) }).where(eq(carrierInvoices.id, incoming.id));

    expect((await get('/financials/counts')).body).toEqual({ blocked: 0, flagged: 0, disputed: 0, overdue: 0 });
  });
});

describe('orders ready to bill', () => {
  const billable = async (role: Role = 'Accounting Operations') => (await get('/financials/billable', role)).body;

  it('lists the orders that have a carrier cost and no invoice yet, each with the invoice it would make', async () => {
    const { order, other } = await scene();

    expect(await billable()).toEqual([
      { id: order.id, code: `ORD-${order.id}`, client: 'Maple & Birch Retail', carrierCost: '400.00', amount: '480.00' },
      { id: other.id, code: `ORD-${other.id}`, client: 'Maple & Birch Retail', carrierCost: '600.00', amount: '720.00' },
    ]);
  });

  it('leaves out an order that has an invoice, one with no carrier invoice on its shipments, and one that is deleted', async () => {
    const { order, other, client, item } = await scene();
    await create(order.id);
    const bare = await createOrder(client.id);
    await createShipmentFor(bare, item.id);
    const gone = await createOrder(client.id, { deletedAt: new Date() });
    await createShipmentFor(gone, item.id);

    expect((await billable()).map((row: { id: number }) => row.id)).toEqual([other.id]);
  });

  it('uses the markup as it is now', async () => {
    const { order } = await scene();
    await send('patch', '/billing-settings', { markupPercent: 50 }, 200, 'Accounting Management');

    expect((await billable())[0]).toMatchObject({ id: order.id, amount: '600.00' });
  });

  it('shows an order again once its invoice is deleted', async () => {
    const { order } = await scene();
    const { id } = (await create(order.id)).body;
    await send('delete', `/invoices/${id}`, { reason: 'Wrong order' }, 204);

    expect((await billable()).map((row: { id: number }) => row.id)).toContain(order.id);
  });
});

describe('what is cached', () => {
  it('shows the status of an invoice as it is now, and its other details after 24 hours', async () => {
    const { order } = await scene();
    const { id } = (await create(order.id)).body;
    await detail(id);
    await rows();

    const target = moment(60);
    await db.update(invoices).set({ status: 'flagged', deadline: target }).where(eq(invoices.id, id));

    expect((await detail(id)).status).toBe('flagged');
    expect((await rows()).data.find((row: { id: number; kind: string }) => row.kind === 'outgoing' && row.id === id).status).toBe('flagged');
    expect((await detail(id)).deadline).toBe('2026-12-17T20:00:00.000Z');
    vi.setSystemTime(Date.now() + 24 * 3_600_000 + 60_000);
    expect((await detail(id)).deadline).toBe(target.toISOString());
  });

  it('shows a renamed client or carrier at once', async () => {
    const { order, client, carrier } = await scene();
    const { id } = (await create(order.id)).body;
    await detail(id);
    await rows();
    const manager = await as('Operations Management');

    await api().patch(`/clients/${client.id}`).set(manager).send({ name: 'Maple Retail' }).expect(200);
    await api().patch(`/carriers/${carrier.id}`).set(manager).send({ name: 'Redline Freight' }).expect(200);

    expect((await detail(id)).client.name).toBe('Maple Retail');
    expect((await rows()).data.map((row: { company: string }) => row.company).sort()).toEqual(['Maple Retail', 'Redline Freight']);
  });

  it('does not cache the filtered lists, the counts or the late fee', async () => {
    const { order } = await scene();
    const { id } = (await create(order.id)).body;
    expect((await rows('?status=blocked')).data).toEqual([]);
    expect((await get('/financials/counts')).body.blocked).toBe(0);

    await db.update(invoices).set({ status: 'blocked' }).where(eq(invoices.id, id));

    expect((await rows('?status=blocked')).data).toHaveLength(1);
    expect((await get('/financials/counts')).body.blocked).toBe(1);
  });
});

