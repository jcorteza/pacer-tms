/** What documents add to the generic resource routes (see resources.e2e-spec.ts for those and who may change them). */
import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { documents, statusChangeLog } from '../src/db/schema.js';
import { closeDatabase, createCarrier, createClient, createDocument, db, resetDatabase } from '../src/db/test/helpers.js';
import type { Role } from '../src/users/roles.js';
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

/** Everyone may read documents; the operations department may change them. */
const OPERATIONS: Role[] = ['Operations Management', 'Warehouse Management', 'Warehouse', 'Dispatcher', 'Customer Service'];
const ACCOUNTING: Role[] = ['Accounting Operations', 'Accounting Management'];

const reader = async () => (await signedIn({ roles: ['Dispatcher'] })).header;

type Query = Record<string, string | number>;
const list = async (query: Query = {}) => (await api().get('/documents').query(query).set(await reader()).expect(200)).body;
const codes = async (query: Query = {}): Promise<string[]> => (await list(query)).data.map((d: { code: string }) => d.code);

async function parties() {
  const carrier = await createCarrier({ name: 'Northline Haulage' });
  const client = await createClient({ name: 'Maple & Birch' });
  return { carrierId: carrier.id, clientId: client.id };
}

const day = (n: number) => new Date(Date.UTC(2026, 10, n, 12));

describe('listed documents', () => {
  it.each([
    ['bill of lading', 'BOL', 'carrier'],
    ['proof of delivery', 'POD', 'carrier'],
    ['carrier insurance', 'INS', 'carrier'],
    ['shipping label', 'LBL', 'client'],
    ['packing list', 'PKL', 'client'],
    ['custom paperwork', 'CPW', 'client'],
  ] as const)('gives a %s its ID and the company of its kind', async (type, prefix, kind) => {
    const doc = await createDocument({ type, ...(await parties()) });

    const [row] = (await list()).data;

    expect(row).toMatchObject({
      code: `${prefix}-${doc.id}`,
      companyKind: kind,
      company: kind === 'carrier' ? 'Northline Haulage' : 'Maple & Birch',
    });
  });

  it('comes newest first, ten to a page, with the total', async () => {
    const { carrierId } = await parties();
    const ids = [];
    for (let n = 1; n <= 11; n++) ids.push((await createDocument({ carrierId, createdAt: day(n) })).id);

    const first = await list();
    const second = await list({ page: 2 });

    expect(first).toMatchObject({ page: 1, pageSize: 10, total: 11, totalPages: 2 });
    expect(first.data[0].code).toBe(`BOL-${ids[10]}`);
    expect(second.data.map((d: { code: string }) => d.code)).toEqual([`BOL-${ids[0]}`]);
  });

  it('filters by type and part of the ID together, however it is capitalised', async () => {
    const owners = await parties();
    const bill = await createDocument({ ...owners });
    const label = await createDocument({ ...owners, type: 'shipping label' });

    expect(await codes({ type: 'shipping label' })).toEqual([`LBL-${label.id}`]);
    expect(await codes({ id: 'bol-' })).toEqual([`BOL-${bill.id}`]);
    expect(await codes({ type: 'shipping label', id: 'bol' })).toEqual([]);
  });

  it("filters by part of the company's name, using the company shown", async () => {
    const owners = await parties();
    // Both name a client and a carrier; each shows only the one its type calls for.
    const bill = await createDocument({ ...owners });
    const label = await createDocument({ ...owners, type: 'shipping label' });

    expect(await codes({ party: 'NORTHLINE' })).toEqual([`BOL-${bill.id}`]);
    expect(await codes({ party: 'birch' })).toEqual([`LBL-${label.id}`]);
    expect((await list({ party: 'birch' })).total).toBe(1);
  });

  it('narrows by status, alone or with the other filters', async () => {
    const owners = await parties();
    const blocked = await createDocument({ ...owners, status: 'blocked' });
    const flagged = await createDocument({ ...owners, status: 'flagged' });
    const flaggedLabel = await createDocument({ ...owners, type: 'shipping label', status: 'flagged' });

    expect(await codes({ status: 'blocked' })).toEqual([`BOL-${blocked.id}`]);
    expect(await codes({ status: 'flagged' })).toEqual([`LBL-${flaggedLabel.id}`, `BOL-${flagged.id}`]);
    expect(await codes({ status: 'flagged', type: 'bill of lading' })).toEqual([`BOL-${flagged.id}`]);
    expect((await list({ status: 'flagged' })).total).toBe(2);
  });

  it('shows a status filter the documents as they are now, even with the unfiltered list cached', async () => {
    const owners = await parties();
    const doc = await createDocument({ ...owners });
    await list();

    await db.update(documents).set({ status: 'flagged' }).where(eq(documents.id, doc.id));

    expect(await codes({ status: 'flagged' })).toEqual([`BOL-${doc.id}`]);
  });

  it('narrows by type, ID and company name all together', async () => {
    const owners = await parties();
    const other = await createCarrier({ name: 'Prairie Rail' });
    const wanted = await createDocument({ ...owners });
    await createDocument({ ...owners, type: 'proof of delivery' });
    await createDocument({ carrierId: other.id });

    expect(await codes({ type: 'bill of lading', id: `BOL-${wanted.id}`, party: 'north' })).toEqual([`BOL-${wanted.id}`]);
    expect(await codes({ type: 'bill of lading', party: 'north' })).toEqual([`BOL-${wanted.id}`]);
    expect(await codes({ type: 'bill of lading', id: 'pod', party: 'north' })).toEqual([]);
  });

  it.each(['Maple', 'Birch', 'Retail', 'Birch Retail', 'maple & birch', 'ch Ret'])(
    'finds a company named "Maple & Birch Retail" by %s, the first, later or several words',
    async (typed) => {
      const client = await createClient({ name: 'Maple & Birch Retail' });
      const other = await createClient({ name: 'Harbor Street Grocers' });
      const label = await createDocument({ type: 'shipping label', clientId: client.id });
      await createDocument({ type: 'shipping label', clientId: other.id });

      expect(await codes({ party: typed })).toEqual([`LBL-${label.id}`]);
    },
  );

  it('leaves out deleted documents', async () => {
    const { carrierId } = await parties();
    await createDocument({ carrierId, deletedAt: new Date() });

    expect(await list()).toMatchObject({ data: [], total: 0 });
  });

  it.each([
    ['an unknown type', { type: 'customs declaration' }],
    ['an unknown status', { status: 'processed' }],
    ['a page of zero', { page: 0 }],
  ])('given %s, responds 400', async (_case, query) => {
    await api().get('/documents').query(query).set(await reader()).expect(400);
  });
});

describe('GET /documents/counts', () => {
  const counts = async (query: Query = {}) =>
    (await api().get('/documents/counts').query(query).set(await reader()).expect(200)).body;

  it('counts the requested, flagged and blocked documents, ignoring deleted ones', async () => {
    const { carrierId } = await parties();
    for (const status of ['requested', 'requested', 'flagged', 'blocked', 'on file'] as const) {
      await createDocument({ carrierId, status });
    }
    await createDocument({ carrierId, status: 'blocked', deletedAt: new Date() });

    expect(await counts()).toEqual({ requested: 2, flagged: 1, blocked: 1 });
  });

  it('counts what the type, ID and company name filters leave, ignoring the status', async () => {
    const owners = await parties();
    const other = await createCarrier({ name: 'Prairie Rail' });
    const wanted = await createDocument({ ...owners, status: 'flagged' });
    await createDocument({ ...owners, status: 'requested' });
    await createDocument({ ...owners, type: 'shipping label', status: 'requested' });
    await createDocument({ carrierId: other.id, status: 'blocked' });

    expect(await counts({ type: 'bill of lading' })).toEqual({ requested: 1, flagged: 1, blocked: 1 });
    // A shipping label's company is its client, so the carrier's name leaves it out.
    expect(await counts({ party: 'north' })).toEqual({ requested: 1, flagged: 1, blocked: 0 });
    expect(await counts({ id: `BOL-${wanted.id}`, party: 'north', type: 'bill of lading' })).toEqual({
      requested: 0,
      flagged: 1,
      blocked: 0,
    });
    expect(await counts({ status: 'flagged', party: 'north' })).toEqual({ requested: 1, flagged: 1, blocked: 0 });
  });

  it.each([...OPERATIONS, ...ACCOUNTING])('is open to %s', async (role) => {
    await api().get('/documents/counts').set((await signedIn({ roles: [role] })).header).expect(200);
  });
});

describe('who may see and save documents', () => {
  it.each(ACCOUNTING)('lets %s read them, but not add or change them', async (role) => {
    const { carrierId } = await parties();
    const doc = await createDocument({ carrierId });
    const { header } = await signedIn({ roles: [role] });

    expect((await api().get('/documents').set(header).expect(200)).body.total).toBe(1);
    await api().get(`/documents/${doc.id}`).set(header).expect(200);
    await api().post('/documents').set(header).send({ type: 'bill of lading', status: 'requested', carrierId }).expect(403);
    await api().patch(`/documents/${doc.id}`).set(header).send({ status: 'flagged' }).expect(403);
  });
});

describe('deleting a document', () => {
  it('needs a reason, and saves it in the log', async () => {
    const { carrierId } = await parties();
    const doc = await createDocument({ carrierId });
    const header = await reader();

    await api().delete(`/documents/${doc.id}`).set(header).expect(400);
    await api().delete(`/documents/${doc.id}`).set(header).send({ reason: '  ' }).expect(400);
    expect((await list()).total).toBe(1);

    await api().delete(`/documents/${doc.id}`).set(header).send({ reason: 'Uploaded twice' }).expect(204);

    expect((await list()).total).toBe(0);
    const [entry] = await db.select().from(statusChangeLog).where(eq(statusChangeLog.action, 'delete'));
    expect(entry).toMatchObject({ entityType: 'document', entityId: String(doc.id), reason: 'Uploaded twice' });
  });

  it.each(ACCOUNTING)('refuses %s', async (role) => {
    const { carrierId } = await parties();
    const doc = await createDocument({ carrierId });

    await api()
      .delete(`/documents/${doc.id}`)
      .set((await signedIn({ roles: [role] })).header)
      .send({ reason: 'Uploaded twice' })
      .expect(403);
  });
});

describe('saving a document', () => {
  const writer = reader;

  it.each([
    ['an unknown type', { type: 'customs declaration' }],
    ['an unknown status', { status: 'processed' }],
    ['a company of the wrong kind', { type: 'shipping label' }],
    ['a company that does not exist', { carrierId: 999 }],
    ['a link of its own', { url: 'https://elsewhere.test/x.pdf' }],
    ['blank notes', { notes: '  ' }],
    ['a file that is not a PDF or image', { file: { name: 'a.docx', type: 'application/msword' } }],
  ])('given %s, responds 400', async (_case, change) => {
    const { carrierId } = await parties();
    const body = { type: 'bill of lading', status: 'requested', carrierId };
    const existing = await createDocument({ carrierId });

    await api().post('/documents').set(await writer()).send({ ...body, ...change }).expect(400);
    await api().patch(`/documents/${existing.id}`).set(await writer()).send(change).expect(400);
  });

  it('given a file, saves the document with no link, since files are not stored yet', async () => {
    const { carrierId } = await parties();

    const res = await api()
      .post('/documents')
      .set(await writer())
      .send({ type: 'bill of lading', status: 'on file', carrierId, file: { name: 'bol.pdf', type: 'application/pdf' } })
      .expect(201);

    expect(res.body).toMatchObject({ status: 'on file', url: null });
  });

  it('keeps notes, without the spaces around them, and clears them', async () => {
    const { carrierId } = await parties();
    const doc = await createDocument({ carrierId });
    const save = async (notes: string | null) => api().patch(`/documents/${doc.id}`).set(await writer()).send({ notes }).expect(200);

    await save('  Page 2 is unreadable  ');
    expect((await list()).data[0].notes).toBe('Page 2 is unreadable');

    await save(null);
    expect((await list()).data[0].notes).toBeNull();
  });

  it('shows an edit on the next read, including a change of type and company', async () => {
    const { carrierId, clientId } = await parties();
    const doc = await createDocument({ carrierId });
    await list();

    await api().patch(`/documents/${doc.id}`).set(await writer()).send({ type: 'packing list', clientId }).expect(200);

    expect((await list()).data[0]).toMatchObject({ code: `PKL-${doc.id}`, company: 'Maple & Birch' });
  });
});

describe('caching', () => {
  it('shows a renamed client or carrier at once, though lists are cached', async () => {
    const { carrierId, clientId } = await parties();
    await createDocument({ carrierId });
    await createDocument({ type: 'shipping label', clientId });
    const manager = (await signedIn({ roles: ['Operations Management'] })).header;
    const companies = async () => (await list()).data.map((d: { company: string }) => d.company).sort();
    expect(await companies()).toEqual(['Maple & Birch', 'Northline Haulage']);

    await api().patch(`/clients/${clientId}`).set(manager).send({ name: 'Maple Retail' }).expect(200);
    await api().patch(`/carriers/${carrierId}`).set(manager).send({ name: 'Northline Freight' }).expect(200);

    expect(await companies()).toEqual(['Maple Retail', 'Northline Freight']);
  });

  it('shows a new document, and an edited one, on the next read of a list already read', async () => {
    const { carrierId } = await parties();
    const first = await createDocument({ carrierId });
    expect(await codes()).toEqual([`BOL-${first.id}`]);

    const created = await api()
      .post('/documents')
      .set(await reader())
      .send({ type: 'bill of lading', status: 'requested', carrierId })
      .expect(201);
    expect(await codes()).toContain(`BOL-${created.body.id}`);

    await api().patch(`/documents/${first.id}`).set(await reader()).send({ type: 'proof of delivery' }).expect(200);
    expect(await codes()).toContain(`POD-${first.id}`);
  });

  it('shows a status changed outside Pacer at once, and its other details only after 24 hours', async () => {
    const { carrierId } = await parties();
    const doc = await createDocument({ carrierId });
    await list();

    await db.update(documents).set({ status: 'blocked', url: 's3://pacer/1.pdf' }).where(eq(documents.id, doc.id));
    vi.setSystemTime(Date.now() + 24 * 3_600_000 - 60_000);
    expect((await list()).data[0]).toMatchObject({ status: 'blocked', url: null });

    vi.setSystemTime(Date.now() + 60_000);
    expect((await list()).data[0]).toMatchObject({ status: 'blocked', url: 's3://pacer/1.pdf' });
  });
});
