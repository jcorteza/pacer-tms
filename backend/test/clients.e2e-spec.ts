/** What clients add to the generic resource routes (see resources.e2e-spec.ts for those and who may write). */
import type { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { orders } from '../src/db/schema.js';
import type { OutgoingStatus } from '../src/db/schema/finance.js';
import type { OrderStatus } from '../src/db/schema/orders.js';
import { closeDatabase, createClient, createInvoiceFor, createOrder, db, resetDatabase } from '../src/db/test/helpers.js';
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
beforeEach(resetDatabase);

/** The rule under test, written out here so the spec states it independently. */
const VIEWERS: Role[] = ['Operations Management', 'Customer Service', 'Dispatcher', 'Accounting Operations', 'Accounting Management'];
const OTHERS = ROLES.filter((role) => !VIEWERS.includes(role));

const contact = { name: 'Hannah Lind', email: 'hannah@maple.test', phone: '555-0100' };
const body = {
  name: 'Maple & Birch',
  address: '2200 Fairview Pkwy',
  city: 'Columbus',
  state: 'OH',
  zip: '43215',
  billingContact: contact,
  shippingContact: contact,
};

const writer = async () => (await signedIn({ roles: ['Customer Service'] })).header;
const DUPLICATE = 'A client with this name already exists';

describe('client fields', () => {
  it.each([
    ['a blank name', { name: '   ' }],
    ['a blank address', { address: ' ' }],
    ['a blank city', { city: '' }],
    ['an unknown state', { state: 'ZZ' }],
    ['a ZIP that is not five digits', { zip: '4321' }],
    ['no contact name', { shippingContact: { ...contact, name: ' ' } }],
    ['no contact email', { shippingContact: { name: 'A', phone: '555-0100' } }],
    ['a bad contact email', { shippingContact: { ...contact, email: 'nope' } }],
    ['an accounting contact with no phone', { billingContact: { ...contact, phone: '' } }],
    ['only an accounting email', { billingContact: { email: 'ap@maple.test' } }],
  ])('given %s, refuses the create and the edit', async (_case, change) => {
    const header = await writer();
    const existing = await createClient();

    await api().post('/clients').set(header).send({ ...body, ...change }).expect(400);
    await api().patch(`/clients/${existing.id}`).set(header).send(change).expect(400);
  });

  it('saves a client given no accounting contact', async () => {
    const { billingContact: _none, ...without } = body;

    const res = await api().post('/clients').set(await writer()).send(without).expect(201);

    expect(res.body.billingContact).toBeNull();
  });

  it('can remove an accounting contact', async () => {
    const client = await createClient();

    const res = await api().patch(`/clients/${client.id}`).set(await writer()).send({ billingContact: null }).expect(200);

    expect(res.body.billingContact).toBeNull();
  });

  it('saves a name trimmed, with single spaces', async () => {
    const res = await api().post('/clients').set(await writer()).send({ ...body, name: '  Maple   &  Birch ' }).expect(201);

    expect(res.body.name).toBe('Maple & Birch');
  });

  it('given the name of another client, however it is spaced or capitalised, refuses a create', async () => {
    await createClient({ name: 'Maple & Birch' });

    const res = await api().post('/clients').set(await writer()).send({ ...body, name: ' MAPLE  & birch ' }).expect(409);

    expect(res.body.message).toBe(DUPLICATE);
  });

  it("given another client's name, refuses a rename", async () => {
    await createClient({ name: 'Maple & Birch' });
    const other = await createClient({ name: 'Harbor Street' });

    const res = await api().patch(`/clients/${other.id}`).set(await writer()).send({ name: 'maple & birch' }).expect(409);

    expect(res.body.message).toBe(DUPLICATE);
  });

  it('lets a client keep its own name in different capitals', async () => {
    const client = await createClient({ name: 'Maple & Birch' });

    await api().patch(`/clients/${client.id}`).set(await writer()).send({ name: 'MAPLE & BIRCH' }).expect(200);
  });
});

describe('GET /clients/:id/activity', () => {
  const activity = async (id: string, role: Role = 'Dispatcher') =>
    (await api().get(`/clients/${id}/activity`).set((await signedIn({ roles: [role] })).header).expect(200)).body;

  /** An order with the given status, created at `at`. */
  async function order(clientId: string, status: OrderStatus, at = '2026-11-01T12:00:00.000Z', deletedAt: Date | null = null) {
    const { id } = await createOrder(clientId);
    await db.update(orders).set({ status, createdAt: new Date(at), deletedAt }).where(eq(orders.id, id));
    return id;
  }

  /** An invoice on an order of its own, since an order has one; that order is a deleted one so it counts as nothing else. */
  const invoice = async (clientId: string, _orderId: number, status: OutgoingStatus, amount: string, deletedAt: Date | null = null) =>
    createInvoiceFor(await createOrder(clientId, { status: 'closed', deletedAt: new Date() }), { status, amount, deletedAt });

  it('counts open orders and open invoices, totals what is outstanding and gives the latest order', async () => {
    const { id } = await createClient();
    const open = await order(id, 'open');
    await order(id, 'in progress');
    await order(id, 'flagged');
    await order(id, 'closed');
    await order(id, 'fulfilled');
    const latest = await order(id, 'closed', '2026-11-15T12:00:00.000Z');
    await invoice(id, open, 'sent', '100.25');
    await invoice(id, open, 'partial payment received', '50.00');
    await invoice(id, open, 'disputed', '10.00');
    await invoice(id, open, 'paid', '999.00');

    expect(await activity(id)).toEqual({
      openOrders: 3,
      openInvoices: 3,
      outstanding: '160.25',
      latestOrder: { id: latest, createdAt: '2026-11-15T12:00:00.000Z' },
    });
  });

  it('ignores deleted rows and other clients', async () => {
    const { id } = await createClient();
    const other = await createClient();
    const theirs = await order(other.id, 'open');
    await invoice(other.id, theirs, 'sent', '500.00');
    const gone = await order(id, 'open', '2026-11-20T12:00:00.000Z', new Date());
    await invoice(id, gone, 'sent', '75.00', new Date());

    expect(await activity(id)).toEqual({ openOrders: 0, openInvoices: 0, outstanding: '0.00', latestOrder: null });
  });

  it.each(VIEWERS)('is open to %s', async (role) => {
    await activity((await createClient()).id, role);
  });

  it.each(OTHERS)('refuses %s with 403', async (role) => {
    const { id } = await createClient();

    await api().get(`/clients/${id}/activity`).set((await signedIn({ roles: [role] })).header).expect(403);
  });

  it('given no such client, responds 404', async () => {
    await api().get(`/clients/${randomUUID()}/activity`).set(await writer()).expect(404);
  });

  it('given no session, responds 401', async () => {
    await api().get(`/clients/${randomUUID()}/activity`).expect(401);
  });
});
