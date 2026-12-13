/** What carriers add to the generic resource routes (see resources.e2e-spec.ts for those and who may write). */
import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { shipments } from '../src/db/schema.js';
import { closeDatabase, createCarrier, createShipment, db, resetDatabase } from '../src/db/test/helpers.js';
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
  // Only the clock is faked: Tue 17 Nov 2026. Sessions are checked against the database's clock.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-17T20:00:00.000Z'));
  await resetDatabase();
});
afterEach(() => vi.useRealTimers());

const writer = async () => (await signedIn({ roles: ['Dispatcher'] })).header;
const DUPLICATE = 'A carrier with this name already exists';

const body = {
  name: 'Northline Haulage',
  scac: 'NLHL',
  contactName: 'Dana Whitfield',
  contactEmail: 'dispatch@northline.test',
  contactPhone: '555-0100',
  fmcsaNumber: '2841107',
  fmcsaType: 'usdot',
};

describe('carrier fields', () => {
  it.each([
    ['a blank name', { name: '  ' }],
    ['a SCAC with a digit', { scac: 'NL1' }],
    ['a SCAC of five letters', { scac: 'NLHLX' }],
    ['a blank contact name', { contactName: ' ' }],
    ['a bad contact email', { contactEmail: 'nope' }],
    ['a blank contact phone', { contactPhone: '' }],
    ['a blank route', { routes: ['Reno to Boise', ' '] }],
    ['an unknown mode', { modes: ['Teleport'] }],
    ['an unknown service level', { serviceLevels: ['overnight drone'] }],
    ['an unknown rate unit', { rate: '1.00', rateUnit: 'league' }],
    ['a negative rate', { rate: '-1.00', rateUnit: 'mile' }],
    ['a rate that is not an amount', { rate: 'cheap', rateUnit: 'mile' }],
    ['a rate with no unit', { rate: '1.00' }],
    ['a negative minimum charge', { minimumCharge: '-1' }],
    ['an accounting contact with only a name', { accountingContactName: 'Alicia Brandt' }],
    ['an accounting contact with no phone', { accountingContactName: 'Alicia Brandt', accountingContactEmail: 'ap@northline.example' }],
    ['a bad accounting contact email', { accountingContactName: 'Alicia Brandt', accountingContactEmail: 'nope', accountingContactPhone: '555' }],
    ['a blank accounting contact name', { accountingContactName: ' ', accountingContactEmail: 'ap@northline.example', accountingContactPhone: '555' }],
  ])('given %s, refuses the create and the edit', async (_case, change) => {
    const header = await writer();
    const existing = await createCarrier();

    await api().post('/carriers').set(header).send({ ...body, ...change }).expect(400);
    await api().patch(`/carriers/${existing.id}`).set(header).send(change).expect(400);
  });

  it('saves the SCAC in capitals and the name with single spaces', async () => {
    const res = await api()
      .post('/carriers')
      .set(await writer())
      .send({ ...body, name: ' Northline   Haulage ', scac: 'nlhl' })
      .expect(201);

    expect(res.body).toMatchObject({ name: 'Northline Haulage', scac: 'NLHL' });
  });

  it('saves a carrier with no SCAC, and can remove one', async () => {
    const header = await writer();
    const { scac: _none, ...without } = body;

    const created = await api().post('/carriers').set(header).send(without).expect(201);
    expect(created.body.scac).toBeNull();

    await api().patch(`/carriers/${created.body.id}`).set(header).send({ scac: 'NLHL' }).expect(200);
    const cleared = await api().patch(`/carriers/${created.body.id}`).set(header).send({ scac: null }).expect(200);
    expect(cleared.body.scac).toBeNull();
  });

  it('saves an optional accounting contact, all of its three fields or none, and can clear it', async () => {
    const header = await writer();
    const contact = { accountingContactName: 'Alicia Brandt', accountingContactEmail: 'ap@northline.example', accountingContactPhone: '(555) 014-2290' };

    const created = await api().post('/carriers').set(header).send({ ...body, ...contact }).expect(201);
    expect(created.body).toMatchObject(contact);
    const plain = await api().post('/carriers').set(header).send({ ...body, name: 'Plain Haulage' }).expect(201);
    expect(plain.body).toMatchObject({ accountingContactName: null, accountingContactEmail: null, accountingContactPhone: null });

    const cleared = await api()
      .patch(`/carriers/${created.body.id}`)
      .set(header)
      .send({ accountingContactName: null, accountingContactEmail: null, accountingContactPhone: null })
      .expect(200);
    expect(cleared.body).toMatchObject({ accountingContactName: null, accountingContactEmail: null, accountingContactPhone: null });
  });

  it('can clear the price', async () => {
    const carrier = await createCarrier({ rate: '2.35', rateUnit: 'mile', minimumCharge: '480.00' });

    const res = await api()
      .patch(`/carriers/${carrier.id}`)
      .set(await writer())
      .send({ rate: null, rateUnit: null, minimumCharge: null })
      .expect(200);

    expect(res.body).toMatchObject({ rate: null, rateUnit: null, minimumCharge: null });
  });

  it("given another carrier's name, however capitalised, refuses a create and a rename", async () => {
    const header = await writer();
    await createCarrier({ name: 'Northline Haulage' });
    const other = await createCarrier({ name: 'Prairie Rail' });

    const created = await api().post('/carriers').set(header).send({ ...body, name: 'NORTHLINE haulage' }).expect(409);
    const renamed = await api().patch(`/carriers/${other.id}`).set(header).send({ name: 'northline haulage' }).expect(409);

    expect([created.body.message, renamed.body.message]).toEqual([DUPLICATE, DUPLICATE]);
  });
});

describe('shipment figures', () => {
  const figures = async (id: number) => {
    const header = (await signedIn({ roles: ['Accounting Operations'] })).header;
    const list = await api().get('/carriers').set(header).expect(200);
    const { activeShipments, lastShipment } = list.body.data.find((c: { id: number }) => c.id === id);
    return { activeShipments, lastShipment };
  };

  const sent = async (carrierId: number, sentAt: string | null, over: Partial<typeof shipments.$inferInsert> = {}) =>
    (await createShipment({ carrierId, sentAt: sentAt ? new Date(sentAt) : null, ...over })).shipment;

  it('counts the active shipments, those not yet delivered, and gives the most recently sent', async () => {
    const { id } = await createCarrier();
    await sent(id, '2026-01-02T12:00:00Z', { status: 'in transit' });
    const latest = await sent(id, '2026-11-10T12:00:00Z', { status: 'delayed' });
    await sent(id, '2026-06-01T12:00:00Z', { status: 'delivered' });
    await sent(id, '2025-12-31T12:00:00Z', { status: 'delivered' });
    await sent(id, null, { status: 'pending' });

    expect(await figures(id)).toEqual({
      activeShipments: 3,
      lastShipment: { id: latest.id, orderId: latest.orderId, sentAt: '2026-11-10T12:00:00.000Z' },
    });
  });

  it.each(['pending', 'incoming', 'in transit', 'arrived', 'delayed', 'flagged'] as const)('counts a shipment that is %s as active', async (status) => {
    const { id } = await createCarrier();
    await sent(id, null, { status });

    expect((await figures(id)).activeShipments).toBe(1);
  });

  it('given only delivered shipments, counts none active but still gives the last one sent', async () => {
    const { id } = await createCarrier();
    const old = await sent(id, '2025-03-01T12:00:00Z', { status: 'delivered' });

    expect(await figures(id)).toMatchObject({ activeShipments: 0, lastShipment: { id: old.id } });
  });

  it("ignores deleted shipments and other carriers'", async () => {
    const { id } = await createCarrier();
    const other = await createCarrier();
    await sent(other.id, '2026-11-01T12:00:00Z');
    await sent(id, '2026-11-02T12:00:00Z', { deletedAt: new Date() });

    expect(await figures(id)).toEqual({ activeShipments: 0, lastShipment: null });
  });

  it('shows a new shipment at once, though carriers are cached', async () => {
    const { id } = await createCarrier();
    expect((await figures(id)).activeShipments).toBe(0);

    const shipment = await sent(id, '2026-11-12T12:00:00Z');
    expect((await figures(id)).activeShipments).toBe(1);

    await db.update(shipments).set({ status: 'delivered' }).where(eq(shipments.id, shipment.id));
    expect((await figures(id)).activeShipments).toBe(0);

    await db.update(shipments).set({ status: 'in transit' }).where(eq(shipments.id, shipment.id));
    expect((await figures(id)).activeShipments).toBe(1);

    await db.update(shipments).set({ deletedAt: new Date() }).where(eq(shipments.id, shipment.id));
    expect((await figures(id)).activeShipments).toBe(0);
  });
});
