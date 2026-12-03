import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { shifts, warehouseCodes } from '../src/db/schema.js';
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

/** The rule under test, written out here rather than imported so the spec states it independently. */
const SCHEDULE_ROLES: Role[] = ['Warehouse Management', 'Operations Management'];
const OTHER_ROLES = ROLES.filter((role) => !SCHEDULE_ROLES.includes(role));

const WEEK = '2026-11-16';
const RENO = 'America/Los_Angeles';

const site = (code: string, over: Parameters<typeof createWarehouse>[1] = {}) =>
  createWarehouse(code, { name: `Site ${code}`, timezone: RENO, ...over });

const names = (body: { name: string }[]) => body.map((w) => w.name);

/** A signed-in warehouse manager assigned to a Reno site. */
async function managedSite() {
  const manager = await signedIn({ roles: ['Warehouse Management'] });
  const warehouse = await site('A1', { managerId: manager.user.id });
  return { ...manager, warehouse };
}

const getWeek = (header: Record<string, string>, warehouseId: number, week: string = WEEK) =>
  api().get(`/schedule/warehouses/${warehouseId}`).query({ week }).set(header);

const worker = (warehouseId: number, lastName: string, over: Parameters<typeof createUser>[0] = {}) =>
  createUser({ warehouseId, lastName, ...over });

/** A one-hour shift starting at `startsAt`. */
const shiftAt = (userId: string, warehouseId: number, startsAt: string) =>
  createShift({ userId, warehouseId, startsAt: new Date(startsAt), endsAt: new Date(Date.parse(startsAt) + 3_600_000) });

describe('GET /schedule/warehouses', () => {
  it('given Operations Management, lists every live warehouse by name with its time zone', async () => {
    const { header } = await signedIn({ roles: ['Operations Management'] });
    const b = await site('A2', { name: 'Beta', timezone: 'America/Denver' });
    const a = await site('A1', { name: 'Alpha' });
    await site('A3', { name: 'Closed', deletedAt: new Date() });

    const res = await getList(header);

    expect(res.body).toEqual([
      { id: a.id, name: 'Alpha', timezone: RENO },
      { id: b.id, name: 'Beta', timezone: 'America/Denver' },
    ]);
  });

  it('given Warehouse Management, lists only the warehouses they manage, however many', async () => {
    const { user, header } = await signedIn({ roles: ['Warehouse Management'] });
    await site('A1', { name: 'Mine', managerId: user.id });
    await site('A2', { name: 'Also mine', managerId: user.id });
    await site('A3', { name: 'Theirs' });

    const res = await getList(header);

    expect(names(res.body)).toEqual(['Also mine', 'Mine']);
  });

  it("goes by the assigned manager, not by the warehouse on the manager's own record", async () => {
    const theirs = await site('A1');
    const { header } = await signedIn({ roles: ['Warehouse Management'], warehouseId: theirs.id });

    expect((await getList(header)).body).toEqual([]);
  });

  it('given both manager roles, lists every warehouse', async () => {
    const { header } = await signedIn({ roles: ['Warehouse Management', 'Operations Management'] });
    await site('A1');

    expect((await getList(header)).body).toHaveLength(1);
  });

  const getList = (header: Record<string, string>) => api().get('/schedule/warehouses').set(header).expect(200);
});

describe('who may read a schedule', () => {
  it.each(OTHER_ROLES)('given only %s, responds 403 on both routes', async (role) => {
    const { header } = await signedIn({ roles: [role] });
    const warehouse = await site('A1');

    await api().get('/schedule/warehouses').set(header).expect(403);
    await getWeek(header, warehouse.id).expect(403);
  });

  it('given no session, responds 401 on both routes', async () => {
    await api().get('/schedule/warehouses').expect(401);
    await api().get('/schedule/warehouses/1').query({ week: WEEK }).expect(401);
  });

  it("given a warehouse manager asking for another manager's site, responds 403", async () => {
    const { header } = await managedSite();
    const other = await site('A2');

    await getWeek(header, other.id).expect(403);
  });

  it('given Operations Management, reads any site', async () => {
    const { header } = await signedIn({ roles: ['Operations Management'] });
    const warehouse = await site('A1');

    await getWeek(header, warehouse.id).expect(200);
  });

  it.each([
    ['does not exist', async () => 999],
    ['was deleted', async () => (await site('A1', { deletedAt: new Date() })).id],
  ])('given a warehouse that %s, responds 404 to Operations', async (_case, warehouseId) => {
    const { header } = await signedIn({ roles: ['Operations Management'] });

    await getWeek(header, await warehouseId()).expect(404);
  });
});

describe('GET /schedule/warehouses/:id', () => {
  it.each([
    ['no week', {}],
    ['a week that is not a date', { week: 'soon' }],
    ['a date that does not exist', { week: '2026-02-30' }],
    ['a date that is not a Monday', { week: '2026-11-17' }],
  ])('given %s, responds 400', async (_case, query) => {
    const { header, warehouse } = await managedSite();

    await api().get(`/schedule/warehouses/${warehouse.id}`).query(query).set(header).expect(400);
  });

  it('describes the warehouse and week', async () => {
    const { header, warehouse } = await managedSite();

    const res = await getWeek(header, warehouse.id).expect(200);

    expect(res.body).toEqual({
      warehouse: { id: warehouse.id, name: 'Site A1', timezone: RENO },
      weekStart: WEEK,
      staff: [],
      shifts: [],
      timeOff: [],
    });
  });

  it("lists only the site's regular warehouse staff, by last name, with exactly these details", async () => {
    const { header, warehouse } = await managedSite();
    const elsewhere = await site('A2');
    const park = await worker(warehouse.id, 'Park', { firstName: 'Jun', title: 'Dock loader' });
    await createUserStatus({ userId: park.id, status: 'lunch' });
    await worker(warehouse.id, 'Bello');
    await worker(warehouse.id, 'Boss', { roles: ['Warehouse', 'Warehouse Management'] });
    await worker(warehouse.id, 'Dispatch', { roles: ['Dispatcher'] });
    await worker(elsewhere.id, 'Away');
    await createUser({ lastName: 'Office' });

    const res = await getWeek(header, warehouse.id).expect(200);

    expect(res.body.staff.map((p: { lastName: string }) => p.lastName)).toEqual(['Bello', 'Park']);
    expect(res.body.staff[1]).toEqual({
      id: park.id,
      firstName: 'Jun',
      lastName: 'Park',
      title: 'Dock loader',
      currentStatus: 'lunch',
    });
  });

  it('given someone with no status on record, reports them as off', async () => {
    const { header, warehouse } = await managedSite();
    await worker(warehouse.id, 'Park');

    const res = await getWeek(header, warehouse.id).expect(200);

    expect(res.body.staff[0].currentStatus).toBe('off');
  });

  it('keeps someone who has since moved on the weeks they worked here', async () => {
    const { header, warehouse } = await managedSite();
    const elsewhere = await site('A2');
    const moved = await worker(elsewhere.id, 'Moved');
    await shiftAt(moved.id, warehouse.id, '2026-11-17T17:00:00Z');

    const thatWeek = await getWeek(header, warehouse.id).expect(200);
    const nextWeek = await getWeek(header, warehouse.id, '2026-11-23').expect(200);

    expect(thatWeek.body.staff.map((p: { id: string }) => p.id)).toEqual([moved.id]);
    expect(nextWeek.body.staff).toEqual([]);
  });

  it('returns shifts as timestamps, leaving out deleted ones and other sites', async () => {
    const { header, warehouse } = await managedSite();
    const elsewhere = await site('A2');
    const jun = await worker(warehouse.id, 'Park');
    const kept = await shiftAt(jun.id, warehouse.id, '2026-11-17T13:00:00.000Z');
    const gone = await shiftAt(jun.id, warehouse.id, '2026-11-18T13:00:00.000Z');
    await db.update(shifts).set({ deletedAt: new Date() }).where(eq(shifts.id, gone.id));
    await shiftAt(jun.id, elsewhere.id, '2026-11-19T13:00:00.000Z');

    const res = await getWeek(header, warehouse.id).expect(200);

    expect(res.body.shifts).toEqual([
      { id: kept.id, userId: jun.id, startsAt: '2026-11-17T13:00:00.000Z', endsAt: '2026-11-17T14:00:00.000Z' },
    ]);
  });

  it.each([
    ['an ordinary week', WEEK, ['2026-11-16T08:00:00.000Z', '2026-11-23T07:00:00.000Z'], ['2026-11-16T07:59:00.000Z', '2026-11-23T08:00:00.000Z']],
    // Starts on daylight time (UTC−7) and ends on standard time (UTC−8).
    ['the week the clocks go back', '2026-10-26', ['2026-10-26T07:00:00.000Z', '2026-11-02T07:30:00.000Z'], ['2026-10-26T06:59:00.000Z', '2026-11-02T08:00:00.000Z']],
  ])("in %s, includes shifts by the date they start on the warehouse's clock", async (_case, week, inside, outside) => {
    const { header, warehouse } = await managedSite();
    const jun = await worker(warehouse.id, 'Park');
    for (const startsAt of [...inside, ...outside]) await shiftAt(jun.id, warehouse.id, startsAt);

    const res = await getWeek(header, warehouse.id, week).expect(200);

    expect(res.body.shifts.map((s: { startsAt: string }) => s.startsAt)).toEqual(inside);
  });

  it("uses the warehouse's own zone to decide the week", async () => {
    const { user, header } = await signedIn({ roles: ['Warehouse Management'] });
    const saltLake = await site('A1', { managerId: user.id, timezone: 'America/Denver' });
    const jun = await worker(saltLake.id, 'Park');
    await shiftAt(jun.id, saltLake.id, '2026-11-16T07:30:00.000Z'); // Mon 00:30 in Salt Lake, still Sunday in Reno

    const res = await getWeek(header, saltLake.id).expect(200);

    expect(res.body.shifts).toHaveLength(1);
  });

  it("returns only the staff's time off that overlaps the week, including ranges that cross it", async () => {
    const { header, warehouse } = await managedSite();
    const elsewhere = await site('A2');
    const jun = await worker(warehouse.id, 'Park');
    const other = await worker(elsewhere.id, 'Away');
    const off = (userId: string, startDate: string, endDate: string) =>
      createTimeOff({ userId, type: 'vacation', startDate, endDate });
    await off(jun.id, '2026-11-09', '2026-11-15');
    await off(jun.id, '2026-11-10', '2026-11-16');
    await off(jun.id, '2026-11-22', '2026-11-25');
    await off(jun.id, '2026-11-23', '2026-11-24');
    await off(other.id, '2026-11-17', '2026-11-17');

    const res = await getWeek(header, warehouse.id).expect(200);

    expect(res.body.timeOff).toEqual([
      { userId: jun.id, type: 'vacation', startDate: '2026-11-10', endDate: '2026-11-16' },
      { userId: jun.id, type: 'vacation', startDate: '2026-11-22', endDate: '2026-11-25' },
    ]);
  });
});

describe('a site’s time zone', () => {
  const body = (managerId: string, timezone?: string) => ({
    name: 'Eastside',
    managerId,
    phone: '555-0103',
    address: '5 Depot Way',
    city: 'Reno',
    state: 'NV',
    zip: '89502',
    ...(timezone === undefined ? {} : { timezone }),
  });

  it.each([
    ['no time zone', undefined],
    ['an unknown time zone', 'America/Nowhere'],
    ['a UTC offset instead of a zone name', '-08:00'],
    ['an empty time zone', ''],
  ])('given %s, a new site is refused with 400', async (_case, timezone) => {
    const { user, header } = await signedIn({ roles: ['Operations Management'] });

    await api().post('/warehouse-codes').set(header).send(body(user.id, timezone)).expect(400);

    expect(await db.select().from(warehouseCodes)).toEqual([]);
  });

  it('is saved on create, can be changed, and a bad change is refused', async () => {
    const { user, header } = await signedIn({ roles: ['Operations Management'] });
    const { body: created } = await api().post('/warehouse-codes').set(header).send(body(user.id, RENO)).expect(201);
    expect(created.timezone).toBe(RENO);

    await api().patch(`/warehouse-codes/${created.id}`).set(header).send({ timezone: 'America/Denver' }).expect(200);
    await api().patch(`/warehouse-codes/${created.id}`).set(header).send({ timezone: 'Mars/Olympus' }).expect(400);

    const [stored] = await db.select().from(warehouseCodes);
    expect(stored.timezone).toBe('America/Denver');
  });
});

describe('a site’s state', () => {
  const body = (managerId: string, state: string) => ({
    name: 'Eastside',
    managerId,
    phone: '555-0103',
    address: '5 Depot Way',
    city: 'Reno',
    state,
    zip: '89502',
    timezone: RENO,
  });

  it.each(['PR', 'NX', 'nv', 'Nevada', ''])('given %j, a new site is refused with 400 and not saved', async (state) => {
    const { user, header } = await signedIn({ roles: ['Operations Management'] });

    await api().post('/warehouse-codes').set(header).send(body(user.id, state)).expect(400);

    expect(await db.select().from(warehouseCodes)).toEqual([]);
  });

  it('given a change to something that is not a US state, refuses it and keeps the old one', async () => {
    const { header } = await signedIn({ roles: ['Operations Management'] });
    const warehouse = await site('A1');

    await api().patch(`/warehouse-codes/${warehouse.id}`).set(header).send({ state: 'ZZ' }).expect(400);

    const [stored] = await db.select().from(warehouseCodes);
    expect(stored.state).toBe(warehouse.state);
  });

  it.each(['NV', 'DC', 'HI'])('given %s, saves the site', async (state) => {
    const { user, header } = await signedIn({ roles: ['Operations Management'] });

    await api().post('/warehouse-codes').set(header).send(body(user.id, state)).expect(201);
  });
});

describe("a user's warehouse on Team", () => {
  const manager = () => signedIn({ roles: ['Operations Management'] });

  it('shows Team each reportee’s location as their warehouse’s current name, or the corporate office', async () => {
    const { user, header } = await manager();
    const warehouse = await site('A1', { name: 'Old name' });
    await createUser({ lastName: 'Atsite', warehouseId: warehouse.id, managerId: user.id });
    await createUser({ lastName: 'Inoffice', managerId: user.id });
    await db.update(warehouseCodes).set({ name: 'New name' }).where(eq(warehouseCodes.id, warehouse.id));

    const res = await api().get('/team').set(header).expect(200);

    expect(res.body.data.map((p: { lastName: string; location: string }) => [p.lastName, p.location])).toEqual([
      ['Atsite', 'New name'],
      ['Inoffice', 'Corporate office'],
    ]);
  });
});

describe('the schedule in demo mode', () => {
  beforeEach(() => {
    vi.stubEnv('DEMO_MODE', 'true');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("lets a demo visitor open both seeded sites and see this week's staff and shifts", async () => {
    const { body: session } = await api().post('/sessions').expect(201);
    const header = { 'x-session-id': session.id };

    const { body: warehouses } = await api().get('/schedule/warehouses').set(header).expect(200);
    expect(warehouses).toHaveLength(2);

    for (const warehouse of warehouses) {
      const today = Temporal.Now.plainDateISO(warehouse.timezone);
      const monday = today.subtract({ days: today.dayOfWeek - 1 }).toString();

      const res = await getWeek(header, warehouse.id, monday).expect(200);

      expect(res.body.staff).toHaveLength(5);
      expect(res.body.shifts.length).toBeGreaterThan(0);
    }
  }, 30_000);
});
