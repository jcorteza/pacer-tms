import type { INestApplication } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import { shifts, statusChangeLog } from '../src/db/schema.js';
import {
  closeDatabase,
  createShift,
  createTimeOff,
  createUser,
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
  // Only the clock is faked: Tue 17 Nov 2026, noon in Reno. Sessions are checked against the database's clock.
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-17T20:00:00.000Z'));
  await resetDatabase();
});
afterEach(() => vi.useRealTimers());

const RENO = 'America/Los_Angeles';
const WEEK = '2026-11-16';
const MON = '2026-11-16'; // yesterday
const TUE = '2026-11-17'; // today
const WED = '2026-11-18';
const THU = '2026-11-19';

type Preset = 'early' | 'mid' | 'late';
const HOURS: Record<Preset, [string, string]> = { early: ['05:00', '13:00'], mid: ['09:00', '17:00'], late: ['13:00', '21:00'] };

/** The instant a Reno clock shows `time` on `date`. */
const at = (date: string, time: string) =>
  new Date(Temporal.PlainDateTime.from(`${date}T${time}`).toZonedDateTime(RENO).epochMilliseconds).toISOString();

/** A new shift at its preset's hours unless told otherwise. */
function newShift(userId: string, date: string, preset: Preset, [from, to]: [string, string] = HOURS[preset]) {
  const endDate = to <= from ? Temporal.PlainDate.from(date).add({ days: 1 }).toString() : date;
  return { userId, preset, startsAt: at(date, from), endsAt: at(endDate, to) };
}

async function setup() {
  const manager = await signedIn({ roles: ['Warehouse Management'], firstName: 'Mona', lastName: 'Ger' });
  const warehouse = await createWarehouse('A1', { managerId: manager.user.id, timezone: RENO });
  const worker = await createUser({ warehouseId: warehouse.id, firstName: 'Jun', lastName: 'Park' });
  return { ...manager, warehouse, worker };
}
type Setup = Awaited<ReturnType<typeof setup>>;

const save = (
  { header, warehouse }: Pick<Setup, 'header' | 'warehouse'>,
  changes: { create?: object[]; update?: object[]; delete?: number[] },
  week = WEEK,
) =>
  api()
    .put(`/schedule/warehouses/${warehouse.id}`)
    .query({ week })
    .set(header)
    .send({ create: [], update: [], delete: [], ...changes });

/** A saved shift, written straight to the database. */
const existing = ({ warehouse, worker }: Setup, date: string, preset: Preset, [from, to] = HOURS[preset]) =>
  createShift({
    userId: worker.id,
    warehouseId: warehouse.id,
    preset,
    startsAt: new Date(at(date, from)),
    endsAt: new Date(at(date, to)),
  });

const live = async () => (await db.select().from(shifts).orderBy(asc(shifts.startsAt))).filter((s) => !s.deletedAt);
const log = () => db.select().from(statusChangeLog).orderBy(asc(statusChangeLog.id));

describe('PUT /schedule/warehouses/:id', () => {
  it('creates, changes and removes shifts in one save, returning the week as it now is', async () => {
    const ctx = await setup();
    const changed = await existing(ctx, WED, 'early');
    const removed = await existing(ctx, THU, 'early');

    const res = await save(ctx, {
      create: [newShift(ctx.worker.id, TUE, 'late')],
      update: [{ id: changed.id, startsAt: at(WED, '06:00'), endsAt: at(WED, '14:00'), reason: 'Dock inspection' }],
      delete: [removed.id],
    }).expect(200);

    expect(res.body.shifts.map((s: { preset: string; startsAt: string }) => [s.preset, s.startsAt])).toEqual([
      ['late', at(TUE, '13:00')],
      ['early', at(WED, '06:00')],
    ]);
    expect(await live()).toHaveLength(2);
    const [gone] = await db.select().from(shifts).where(eq(shifts.id, removed.id));
    expect(gone.deletedAt).not.toBeNull();
  });

  it('accepts an empty save and records nothing', async () => {
    const ctx = await setup();

    await save(ctx, {}).expect(200);

    expect(await log()).toEqual([]);
  });

  it('accepts overlapping shifts and a double', async () => {
    const ctx = await setup();

    await save(ctx, { create: [newShift(ctx.worker.id, WED, 'early'), newShift(ctx.worker.id, WED, 'mid')] }).expect(200);

    expect(await live()).toHaveLength(2);
  });
});

describe('changing hours', () => {
  it('may run a shift past midnight, as it still starts on the same day', async () => {
    const ctx = await setup();
    const shift = await existing(ctx, WED, 'late');

    await save(ctx, { update: [{ id: shift.id, startsAt: at(WED, '15:00'), endsAt: at(THU, '01:00'), reason: 'Late truck' }] }).expect(200);
  });
});

describe('saving shifts outside the week being viewed', () => {
  const NEXT_MON = '2026-11-23';

  // How far ahead a copy reaches is the UI's choice; the API only refuses the past.
  it.each([NEXT_MON, '2027-03-01'])('accepts a new shift on %s, and returns the week saved from', async (date) => {
    const ctx = await setup();

    const res = await save(ctx, { create: [newShift(ctx.worker.id, date, 'early')] }).expect(200);

    expect(res.body.weekStart).toBe(WEEK);
    expect(await live()).toHaveLength(1);
  });

  it('can replace a shift there', async () => {
    const ctx = await setup();
    const old = await existing(ctx, NEXT_MON, 'early');

    await save(ctx, { create: [newShift(ctx.worker.id, NEXT_MON, 'early')], delete: [old.id] }).expect(200);

    expect(await live()).toHaveLength(1);
  });

  it('accepts a save made while viewing a past week', async () => {
    const ctx = await setup();

    await save(ctx, { create: [newShift(ctx.worker.id, TUE, 'early')] }, '2026-11-09').expect(200);
  });

  it.each([
    ['a preset already taken', async (ctx: Setup) => void (await existing(ctx, NEXT_MON, 'early'))],
    ['time off', async (ctx: Setup) => void (await createTimeOff({ userId: ctx.worker.id, startDate: NEXT_MON, endDate: NEXT_MON }))],
  ])('still applies the rule for %s there, saving nothing', async (_case, arrange) => {
    const ctx = await setup();
    await arrange(ctx);
    const before = await live();

    await save(ctx, { create: [newShift(ctx.worker.id, WED, 'early'), newShift(ctx.worker.id, NEXT_MON, 'early')] }).expect(400);

    expect(await live()).toEqual(before);
  });
});

describe('what a refused save says', () => {
  it('lists every failed change, each with who, when, which shift and why, and saves nothing', async () => {
    const ctx = await setup();
    await createTimeOff({ userId: ctx.worker.id, startDate: THU, endDate: THU });

    const res = await save(ctx, {
      create: [
        newShift(ctx.worker.id, WED, 'late'), // fine, but not saved either
        newShift(ctx.worker.id, THU, 'early'),
        newShift(ctx.worker.id, '2026-11-20', 'mid', ['09:00', '18:00']),
      ],
      delete: [999],
    }).expect(400);

    expect(res.body.message).toEqual([
      expect.stringMatching(/999.*not .*shift at this warehouse/i),
      expect.stringMatching(/Jun Park.*Early.*Thu 19.*vacation/),
      expect.stringMatching(/Jun Park.*Mid.*Fri 20.*reason/i),
    ]);
    expect(await live()).toEqual([]);
    expect(await log()).toEqual([]);
  });
});

describe('who may save', () => {
  const SCHEDULE_ROLES: Role[] = ['Warehouse Management', 'Operations Management'];

  it.each(ROLES.filter((role) => !SCHEDULE_ROLES.includes(role)))('given only %s, responds 403', async (role) => {
    const { warehouse } = await setup();
    const { header } = await signedIn({ roles: [role] });

    await save({ header, warehouse }, {}).expect(403);
  });

  it('lets Operations save at any site', async () => {
    const { warehouse, worker } = await setup();
    const { header } = await signedIn({ roles: ['Operations Management'] });

    await save({ header, warehouse }, { create: [newShift(worker.id, WED, 'early')] }).expect(200);
  });

  it("given another manager's site, responds 403 and changes nothing", async () => {
    const { warehouse, worker } = await setup();
    const { header } = await signedIn({ roles: ['Warehouse Management'] });

    await save({ header, warehouse }, { create: [newShift(worker.id, WED, 'early')] }).expect(403);

    expect(await live()).toEqual([]);
  });

  it('given no session, responds 401', async () => {
    const { warehouse } = await setup();

    await api().put(`/schedule/warehouses/${warehouse.id}`).query({ week: WEEK }).send({}).expect(401);
  });
});

describe('a save with one bad change', () => {
  /** A good change sent along with the bad one must not be kept. */
  async function expectRefused(ctx: Setup, changes: { create?: object[]; update?: object[]; delete?: number[] }) {
    const before = await live();
    const good = newShift(ctx.worker.id, '2026-11-20', 'early');

    await save(ctx, { ...changes, create: [good, ...(changes.create ?? [])] }).expect(400);

    expect(await live()).toEqual(before);
    expect(await log()).toEqual([]);
  }

  const long = { reason: 'Truck', allowLongShift: true };

  it.each([
    ['ends when it starts', (id: string) => ({ ...newShift(id, WED, 'early'), endsAt: at(WED, '05:00'), reason: 'x' })],
    ['ends before it starts', (id: string) => ({ ...newShift(id, WED, 'early'), endsAt: at(WED, '04:00'), reason: 'x' })],
    ['is over 12h without the override', (id: string) => ({ ...newShift(id, WED, 'early', ['05:00', '17:30']), reason: 'x' })],
    ['is over 18h even with the override', (id: string) => ({ ...newShift(id, WED, 'early', ['05:00', '23:30']), ...long })],
    ['is adjusted with no reason', (id: string) => newShift(id, WED, 'early', ['06:00', '14:00'])],
    ['is adjusted with a blank reason', (id: string) => ({ ...newShift(id, WED, 'early', ['06:00', '14:00']), reason: '  ' })],
    ['has a reason over 100 characters', (id: string) => ({ ...newShift(id, WED, 'early', ['06:00', '14:00']), reason: 'a'.repeat(101) })],
    ['has an unknown preset', (id: string) => ({ ...newShift(id, WED, 'early'), preset: 'night' })],
    ['is on a past day', (id: string) => newShift(id, MON, 'early')],
  ])('given a new shift that %s, changes nothing', async (_case, bad) => {
    const ctx = await setup();

    await expectRefused(ctx, { create: [bad(ctx.worker.id)] });
  });

  it.each([
    ['at another warehouse', async () => (await createUser({ warehouseId: (await createWarehouse('A2')).id })).id],
    ['at the corporate office', async () => (await createUser()).id],
    ['who is not warehouse staff', async (id: number) => (await createUser({ warehouseId: id, roles: ['Dispatcher'] })).id],
    ['who is a manager', async (id: number) => (await createUser({ warehouseId: id, roles: ['Warehouse', 'Warehouse Management'] })).id],
  ])('given someone %s, changes nothing', async (_case, someone) => {
    const ctx = await setup();

    await expectRefused(ctx, { create: [newShift(await someone(ctx.warehouse.id), WED, 'early')] });
  });

  it('given a preset the person already has that day, changes nothing', async () => {
    const ctx = await setup();
    await existing(ctx, WED, 'early');

    await expectRefused(ctx, { create: [newShift(ctx.worker.id, WED, 'early')] });
  });

  it('given the same preset twice in the save itself, changes nothing', async () => {
    const ctx = await setup();

    await expectRefused(ctx, { create: [newShift(ctx.worker.id, WED, 'mid'), newShift(ctx.worker.id, WED, 'mid')] });
  });

  it('allows a preset to be removed and added again in one save', async () => {
    const ctx = await setup();
    const old = await existing(ctx, WED, 'early');

    await save(ctx, { create: [newShift(ctx.worker.id, WED, 'early')], delete: [old.id] }).expect(200);
  });

  it.each(['update', 'delete'] as const)('given a past shift to %s, changes nothing', async (change) => {
    const ctx = await setup();
    const past = await existing(ctx, MON, 'early');

    await expectRefused(
      ctx,
      change === 'delete'
        ? { delete: [past.id] }
        : { update: [{ id: past.id, startsAt: at(MON, '06:00'), endsAt: at(MON, '14:00'), reason: 'x' }] },
    );
  });

  // The UI can only change a shift's hours or remove it.
  it.each([
    ['move it to a later day', () => ({ startsAt: at(THU, '05:00'), endsAt: at(THU, '13:00') })],
    ['move it to a past day', () => ({ startsAt: at(MON, '05:00'), endsAt: at(MON, '13:00') })],
    ['give it to someone else', async (ctx: Setup) => ({ userId: (await createUser({ warehouseId: ctx.warehouse.id })).id })],
    ['change its preset', () => ({ preset: 'mid' })],
  ])('given an update that would %s, changes nothing', async (_case, change) => {
    const ctx = await setup();
    const shift = await existing(ctx, WED, 'early');
    const hours = { startsAt: at(WED, '05:00'), endsAt: at(WED, '13:00') };

    await expectRefused(ctx, { update: [{ id: shift.id, ...hours, ...(await change(ctx)) }] });
  });

  it.each([
    ['does not exist', async () => 999],
    ['was already removed', async (ctx: Setup) => {
      const shift = await existing(ctx, WED, 'early');
      await db.update(shifts).set({ deletedAt: new Date() }).where(eq(shifts.id, shift.id));
      return shift.id;
    }],
    ["is another warehouse's", async (ctx: Setup) => {
      const other = await createWarehouse('A2');
      return (await createShift({ userId: ctx.worker.id, warehouseId: other.id, startsAt: new Date(at(WED, '05:00')), endsAt: new Date(at(WED, '13:00')) })).id;
    }],
  ])('given a shift to remove that %s, changes nothing', async (_case, id) => {
    const ctx = await setup();

    await expectRefused(ctx, { delete: [await id(ctx)] });
  });
});

describe("what is and isn't a past day", () => {
  it("goes by the warehouse's date: today can still be changed late in the evening", async () => {
    const ctx = await setup();
    vi.setSystemTime(new Date('2026-11-18T07:00:00.000Z')); // Tue 23:00 in Reno, already Wed in UTC

    await save(ctx, { create: [newShift(ctx.worker.id, TUE, 'early')] }).expect(200);
  });
});

describe('long shifts', () => {
  it('needs no override at exactly 12 hours', async () => {
    const ctx = await setup();

    await save(ctx, { create: [{ ...newShift(ctx.worker.id, WED, 'early', ['05:00', '17:00']), reason: 'Truck' }] }).expect(200);
  });

  it('saves up to exactly 18 hours with the override and a reason, logging the override', async () => {
    const ctx = await setup();

    await save(ctx, {
      create: [{ ...newShift(ctx.worker.id, WED, 'early', ['05:00', '23:00']), reason: 'Late truck', allowLongShift: true }],
    }).expect(200);

    const entries = await log();
    expect(entries.map((e) => e.action)).toEqual(['create', 'override-long-shift']);
    expect(entries[1]).toMatchObject({ entityType: 'shift', userId: ctx.user.id, reason: 'Late truck' });
    expect(entries[1].description).toContain('05:00–23:00');
  });
});

describe('time off', () => {
  const off = (ctx: Setup, type: 'vacation' | 'leave' | 'sick', date: string) =>
    createTimeOff({ userId: ctx.worker.id, type, startDate: date, endDate: date });

  it.each(['vacation', 'leave', 'sick'] as const)('given %s that day, refuses a new shift', async (type) => {
    const ctx = await setup();
    await off(ctx, type, WED);

    await save(ctx, { create: [newShift(ctx.worker.id, WED, 'early')] }).expect(400);

    expect(await live()).toEqual([]);
  });

  it('on a sick day, lets an existing shift be removed but not changed', async () => {
    const ctx = await setup();
    const shift = await existing(ctx, TUE, 'early');
    await off(ctx, 'sick', TUE);

    await save(ctx, { update: [{ id: shift.id, startsAt: at(TUE, '06:00'), endsAt: at(TUE, '14:00'), reason: 'x' }] }).expect(400);
    await save(ctx, { delete: [shift.id] }).expect(200);

    expect(await live()).toEqual([]);
  });

  it.each(['vacation', 'leave'] as const)('refuses an overnight shift running into %s', async (type) => {
    const ctx = await setup();
    await off(ctx, type, THU);

    await save(ctx, { create: [{ ...newShift(ctx.worker.id, WED, 'late', ['18:00', '02:00']), reason: 'x' }] }).expect(400);
  });

  it('accepts a shift ending exactly at midnight before vacation', async () => {
    const ctx = await setup();
    await off(ctx, 'vacation', THU);

    await save(ctx, { create: [{ ...newShift(ctx.worker.id, WED, 'late', ['16:00', '00:00']), reason: 'x' }] }).expect(200);
  });
});

describe('the audit log', () => {
  it('records each change with who made it, and no reason when none was needed', async () => {
    const ctx = await setup();
    const removed = await existing(ctx, THU, 'early');

    await save(ctx, { create: [newShift(ctx.worker.id, WED, 'early')], delete: [removed.id] }).expect(200);

    const entries = await log();
    expect(entries.map((e) => [e.entityType, e.action, e.userId, e.reason])).toEqual(
      expect.arrayContaining([
        ['shift', 'create', ctx.user.id, null],
        ['shift', 'delete', ctx.user.id, null],
      ]),
    );
    expect(entries).toHaveLength(2);
  });

  it('describes an adjustment with the old and new hours, and keeps its reason', async () => {
    const ctx = await setup();
    const shift = await existing(ctx, WED, 'early');

    await save(ctx, {
      update: [{ id: shift.id, startsAt: at(WED, '06:00'), endsAt: at(WED, '14:00'), reason: '  Dock inspection ' }],
    }).expect(200);

    const [entry] = await log();
    expect(entry).toMatchObject({ action: 'update', entityId: String(shift.id), reason: 'Dock inspection' });
    expect(entry.description).toContain('05:00–13:00');
    expect(entry.description).toContain('06:00–14:00');
    expect(entry.description).toContain('Jun Park');
  });

  it('needs no reason to reset a shift to its preset, but still records it', async () => {
    const ctx = await setup();
    const shift = await existing(ctx, WED, 'early', ['06:00', '14:00']);

    await save(ctx, { update: [{ id: shift.id, startsAt: at(WED, '05:00'), endsAt: at(WED, '13:00') }] }).expect(200);

    expect(await log()).toMatchObject([{ action: 'update', reason: null }]);
  });

  it('given a copy of an adjusted shift with no reason of its own, reuses the original’s', async () => {
    const ctx = await setup();
    const { body } = await save(ctx, {
      create: [{ ...newShift(ctx.worker.id, WED, 'early', ['06:00', '14:00']), reason: 'Dock inspection' }],
    }).expect(200);

    await save(ctx, { create: [{ ...newShift(ctx.worker.id, THU, 'early', ['06:00', '14:00']), copiedFrom: body.shifts[0].id }] }).expect(200);

    expect((await log()).map((e) => e.reason)).toEqual(['Dock inspection', 'Dock inspection']);
  });

  it('given a copy of a shift that never had a reason, still asks for one', async () => {
    const ctx = await setup();
    const plain = await existing(ctx, WED, 'early');

    await save(ctx, { create: [{ ...newShift(ctx.worker.id, THU, 'early', ['06:00', '14:00']), copiedFrom: plain.id }] }).expect(400);

    expect(await live()).toHaveLength(1);
  });

  it.each([
    ['at its preset hours', {}, ['05:00', '13:00']],
    ['adjusted, with its own reason', { reason: 'Dock' }, ['06:00', '14:00']],
    ['adjusted, with no reason', {}, ['06:00', '14:00']],
  ] as const)("refuses to copy another warehouse's shift (%s)", async (_case, extra, [from, to]) => {
    const ctx = await setup();
    const other = await createWarehouse('A2');
    const theirs = await createShift({ userId: ctx.worker.id, warehouseId: other.id });

    await save(ctx, { create: [{ ...newShift(ctx.worker.id, THU, 'early', [from, to]), ...extra, copiedFrom: theirs.id }] }).expect(400);

    expect((await live()).map((s) => s.warehouseId)).toEqual([other.id]);
  });

  const entry = { entityType: 'item', entityId: '1', action: 'update', description: 'd' };

  it('accepts an optional reason on an entry of any kind', async () => {
    const { header } = await signedIn();

    const withReason = await api().post('/status-change-log').set(header).send({ ...entry, reason: 'Recount' }).expect(201);
    const without = await api().post('/status-change-log').set(header).send(entry).expect(201);

    expect([withReason.body.reason, without.body.reason]).toEqual(['Recount', null]);
  });

  it.each([
    ['entityType', 'shift'],
    ['action', 'override-long-shift'],
  ])('cannot be given a schedule entry by hand (%s %s)', async (field, value) => {
    const { header } = await signedIn();

    await api().post('/status-change-log').set(header).send({ ...entry, [field]: value }).expect(400);

    expect(await log()).toEqual([]);
  });
});

describe("a week's adjusted shifts", () => {
  const read = ({ header, warehouse }: Setup) => api().get(`/schedule/warehouses/${warehouse.id}`).query({ week: WEEK }).set(header).expect(200);
  const adjusted = (ctx: Setup, reason: string) => ({ ...newShift(ctx.worker.id, WED, 'early', ['06:00', '14:00']), reason });

  it('carry the latest reason logged for them', async () => {
    const ctx = await setup();
    const { body } = await save(ctx, { create: [adjusted(ctx, 'Dock inspection')] }).expect(200);
    const [{ id }] = body.shifts;
    await save(ctx, { update: [{ id, startsAt: at(WED, '07:00'), endsAt: at(WED, '15:00'), reason: 'Late delivery' }] }).expect(200);

    const res = await read(ctx);

    expect(res.body.shifts[0].adjustReason).toBe('Late delivery');
  });

  it('carry none once reset to the preset', async () => {
    const ctx = await setup();
    const { body } = await save(ctx, { create: [adjusted(ctx, 'Dock inspection')] }).expect(200);
    await save(ctx, { update: [{ id: body.shifts[0].id, startsAt: at(WED, '05:00'), endsAt: at(WED, '13:00') }] }).expect(200);

    const res = await read(ctx);

    expect(res.body.shifts[0].adjustReason).toBeNull();
  });
});
