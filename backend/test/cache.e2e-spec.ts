/**
 * Server-side caching. A write made through the API shows on the next read; a change Pacer never sees (written
 * straight to the database here) shows once the data's TTL passes.
 */
import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { shifts, users, userStatuses, warehouseCodes } from '../src/db/schema.js';
import {
  closeDatabase,
  createShift,
  createTimeOff,
  createUser,
  createUserStatus,
  createWarehouse,
  db,
  resetDatabase,
} from '../src/db/test/helpers.js';
import { apiClient, createTestApp, signedIn } from './support/app.js';
import { type Resource, resources } from './support/resources.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const TTL = { reference: 24 * HOUR, people: HOUR, shifts: 24 * HOUR, timeOff: 5 * MINUTE };

const RENO = 'America/Los_Angeles';
const WEEK = '2026-11-16';
const NEXT_WEEK = '2026-11-23';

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
  // Only the clock is faked: Tue 17 Nov 2026, noon in Reno. Sessions are checked against the database's clock.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-17T20:00:00.000Z'));
  await resetDatabase();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const wait = (ms: number) => vi.setSystemTime(Date.now() + ms);

type Header = Record<string, string>;
type RowId = string | number;

const CACHED_PATHS = ['carriers', 'clients', 'items', 'warehouse-codes', 'building-codes', 'item-locations'];
const cachedResources = resources.filter((r) => CACHED_PATHS.includes(r.path));

const listIds = async (path: string, header: Header, page = 1): Promise<RowId[]> => {
  const res = await api().get(`/${path}`).query({ page }).set(header).expect(200);
  return res.body.data.map((row: { id: RowId }) => row.id);
};

/** One row of the resource, created through the API by someone allowed to write it. */
async function created(resource: Resource) {
  const { header } = await signedIn({ roles: ['Operations Management'] });
  const body = await resource.setup();
  const add = async (n: number) => (await api().post(`/${resource.path}`).set(header).send(body(n)).expect(201)).body;
  return { header, add, row: await add(1) };
}

/** A removal Pacer never hears about. */
const removeBehindTheApi = ({ table }: Resource, id: RowId) =>
  db.update(table).set({ deletedAt: new Date() }).where(eq(table.id, id));

describe.each(cachedResources)('cached $path', (resource) => {
  const { path, patch } = resource;
  // Carriers affect shipments under way, so they are re-read sooner.
  const ttl = path === 'carriers' ? 15 * MINUTE : TTL.reference;

  it('shows a create, change and removal made through the API on the next read', async () => {
    const { header, add, row } = await created(resource);
    expect(await listIds(path, header)).toContain(row.id);
    await api().get(`/${path}/${row.id}`).set(header).expect(200);

    const second = await add(2);
    expect(await listIds(path, header)).toContain(second.id);

    await api().patch(`/${path}/${row.id}`).set(header).send(patch!).expect(200);
    const one = await api().get(`/${path}/${row.id}`).set(header).expect(200);
    const list = await api().get(`/${path}`).query({ page: 1 }).set(header).expect(200);
    expect(one.body).toMatchObject(patch!);
    expect(list.body.data.find((r: { id: RowId }) => r.id === row.id)).toMatchObject(patch!);

    if (resource.noRemove) return;
    await api().delete(`/${path}/${row.id}`).set(header).expect(204);
    expect(await listIds(path, header)).not.toContain(row.id);
    await api().get(`/${path}/${row.id}`).set(header).expect(404);
  });

  it('shows a change made outside Pacer only once its TTL passes', async () => {
    const { header, row } = await created(resource);
    await listIds(path, header);
    await api().get(`/${path}/${row.id}`).set(header).expect(200);

    await removeBehindTheApi(resource, row.id);
    wait(ttl - MINUTE);
    expect(await listIds(path, header)).toContain(row.id);
    await api().get(`/${path}/${row.id}`).set(header).expect(200);

    wait(MINUTE);
    expect(await listIds(path, header)).not.toContain(row.id);
    await api().get(`/${path}/${row.id}`).set(header).expect(404);
  });
});

async function managedSite() {
  const manager = await signedIn({ roles: ['Warehouse Management'], lastName: 'Ger' });
  const warehouse = await createWarehouse('A1', { managerId: manager.user.id, name: 'Reno', timezone: RENO });
  const worker = await createUser({ warehouseId: warehouse.id, lastName: 'Park', managerId: manager.user.id });
  return { ...manager, warehouse, worker };
}

describe('cached team', () => {
  const team = async (header: Header) => (await api().get('/team').set(header).expect(200)).body.data;
  const lastNames = async (header: Header) => (await team(header)).map((p: { lastName: string }) => p.lastName);

  it('shows a reporting change made outside Pacer only after an hour', async () => {
    const { user, header } = await managedSite();
    expect(await lastNames(header)).toEqual(['Park']);

    await createUser({ lastName: 'Bello', managerId: user.id });
    wait(TTL.people - MINUTE);
    expect(await lastNames(header)).toEqual(['Park']);

    wait(MINUTE);
    expect(await lastNames(header)).toEqual(['Bello', 'Park']);
  });

  it("never serves one manager another's reportees", async () => {
    const { header } = await managedSite();
    const other = await signedIn({ roles: ['Operations Management'] });
    await createUser({ lastName: 'Bello', managerId: other.user.id });

    expect(await lastNames(header)).toEqual(['Park']);
    expect(await lastNames(other.header)).toEqual(['Bello']);
  });

  it("shows a warehouse's new name on the next read", async () => {
    const { header, warehouse } = await managedSite();
    await team(header);

    await api().patch(`/warehouse-codes/${warehouse.id}`).set(header).send({ name: 'Sparks' }).expect(200);

    expect((await team(header))[0].location).toBe('Sparks');
  });
});

describe('cached schedule weeks', () => {
  type Site = Awaited<ReturnType<typeof managedSite>>;

  const week = async ({ header, warehouse }: Site, start = WEEK) =>
    (await api().get(`/schedule/warehouses/${warehouse.id}`).query({ week: start }).set(header).expect(200)).body;

  const getStatus = ({ header, warehouse }: Site) =>
    api().get(`/schedule/warehouses/${warehouse.id}`).query({ week: WEEK }).set(header);

  /** An Early shift on `date` as the API takes it. */
  const early = (userId: string, date: string) => ({
    userId,
    preset: 'early',
    startsAt: `${date}T13:00:00.000Z`,
    endsAt: `${date}T21:00:00.000Z`,
  });

  const save = ({ header, warehouse }: Site, create: object[], start = WEEK) =>
    api()
      .put(`/schedule/warehouses/${warehouse.id}`)
      .query({ week: start })
      .set(header)
      .send({ create, update: [], delete: [] });

  it('shows a save on the next read of every week it touched, including one copied into', async () => {
    const site = await managedSite();
    expect((await week(site)).shifts).toEqual([]);
    expect((await week(site, NEXT_WEEK)).shifts).toEqual([]);

    await save(site, [early(site.worker.id, '2026-11-18'), early(site.worker.id, '2026-11-24')]).expect(200);

    expect((await week(site)).shifts).toHaveLength(1);
    expect((await week(site, NEXT_WEEK)).shifts).toHaveLength(1);
  });

  it('shows a shift changed outside Pacer only after 24 hours', async () => {
    const site = await managedSite();
    const shift = await createShift({ userId: site.worker.id, warehouseId: site.warehouse.id });
    await week(site);

    await db.update(shifts).set({ deletedAt: new Date() }).where(eq(shifts.id, shift.id));
    wait(TTL.shifts - MINUTE);
    expect((await week(site)).shifts).toHaveLength(1);

    wait(MINUTE);
    expect((await week(site)).shifts).toEqual([]);
  });

  it('shows new time off after five minutes', async () => {
    const site = await managedSite();
    await week(site);

    await createTimeOff({ userId: site.worker.id, type: 'sick' });
    wait(TTL.timeOff - 1000);
    expect((await week(site)).timeOff).toEqual([]);

    wait(1000);
    expect((await week(site)).timeOff).toMatchObject([{ userId: site.worker.id, type: 'sick' }]);
  });

  it("always shows each person's status as it is now", async () => {
    const site = await managedSite();
    await createUserStatus({ userId: site.worker.id, status: 'on_shift' });
    expect((await week(site)).staff[0].currentStatus).toBe('on_shift');

    await db.update(userStatuses).set({ status: 'lunch' }).where(eq(userStatuses.userId, site.worker.id));

    expect((await week(site)).staff[0].currentStatus).toBe('lunch');
  });

  it('shows someone newly assigned to the warehouse only after an hour', async () => {
    const site = await managedSite();
    await week(site);

    await createUser({ warehouseId: site.warehouse.id, lastName: 'Bello' });
    wait(TTL.people - MINUTE);
    expect((await week(site)).staff).toHaveLength(1);

    wait(MINUTE);
    expect((await week(site)).staff).toHaveLength(2);
  });

  it('given a newly assigned person is scheduled, lists them and their time off with the saved week', async () => {
    const site = await managedSite();
    await week(site);
    const bello = await createUser({ warehouseId: site.warehouse.id, lastName: 'Bello' });
    await createTimeOff({ userId: bello.id, startDate: '2026-11-20', endDate: '2026-11-20' });

    const res = await save(site, [early(bello.id, '2026-11-18')]).expect(200);

    expect(res.body.staff.map((p: { lastName: string }) => p.lastName)).toEqual(['Bello', 'Park']);
    expect(res.body.timeOff).toMatchObject([{ userId: bello.id }]);
  });

  it("given the warehouse's time zone changes, sorts shifts into weeks by the new one", async () => {
    const site = await managedSite();
    // Sunday 22:00 in Reno, but already Monday 01:00 in New York.
    await createShift({
      userId: site.worker.id,
      warehouseId: site.warehouse.id,
      startsAt: new Date('2026-11-16T06:00:00Z'),
      endsAt: new Date('2026-11-16T07:00:00Z'),
    });
    expect((await week(site)).shifts).toEqual([]);

    await api()
      .patch(`/warehouse-codes/${site.warehouse.id}`)
      .set(site.header)
      .send({ timezone: 'America/New_York' })
      .expect(200);

    const after = await week(site);
    expect(after.warehouse.timezone).toBe('America/New_York');
    expect(after.shifts).toHaveLength(1);
  });

  it('checks a save against the database, not against the cached week', async () => {
    const site = await managedSite();
    await week(site);
    await createTimeOff({ userId: site.worker.id, startDate: '2026-11-18', endDate: '2026-11-18' });

    await save(site, [early(site.worker.id, '2026-11-18')]).expect(400);

    expect((await week(site)).shifts).toEqual([]);
  });

  it('refuses to schedule someone deleted since the week was cached', async () => {
    const site = await managedSite();
    expect((await week(site)).staff).toHaveLength(1);
    // Pacer can't delete users, so this only happens behind its back.
    await db.delete(users).where(eq(users.id, site.worker.id));
    expect((await week(site)).staff).toHaveLength(1);

    const res = await save(site, [early(site.worker.id, '2026-11-18')]).expect(400);

    expect(JSON.stringify(res.body)).toContain('only this warehouse’s staff can be scheduled here');
    expect(await db.select().from(shifts)).toEqual([]);
  });

  it('refuses a manager as soon as the warehouse is no longer theirs, even with the week cached', async () => {
    const site = await managedSite();
    await week(site);
    const successor = await createUser();

    await db.update(warehouseCodes).set({ managerId: successor.id }).where(eq(warehouseCodes.id, site.warehouse.id));

    await getStatus(site).expect(403);
  });

  it('refuses someone as soon as they lose the role, even with the week cached', async () => {
    const site = await managedSite();
    await week(site);

    await db.update(users).set({ roles: ['Warehouse'] }).where(eq(users.id, site.user.id));

    await getStatus(site).expect(403);
  });
});

describe('a new demo session', () => {
  it('serves nothing cached from the data it replaced', async () => {
    const { header } = await signedIn({ roles: ['Operations Management'] });
    const warehouse = await createWarehouse('Z9', { name: 'Before the reset' });
    const names = async (session: Header): Promise<string[]> => {
      const res = await api().get('/warehouse-codes').query({ page: 1 }).set(session).expect(200);
      return res.body.data.map((w: { name: string }) => w.name);
    };
    expect(await names(header)).toContain(warehouse.name);

    vi.stubEnv('DEMO_MODE', 'true');
    const demo = await api().post('/sessions').expect(201);

    expect(await names({ 'x-session-id': demo.body.id })).not.toContain(warehouse.name);
  });
});
