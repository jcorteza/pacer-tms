import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDatabase } from '../seed/index.js';
import * as schema from '../schema.js';
import { closeDatabase, db, resetDatabase } from './helpers.js';

afterAll(closeDatabase);

/** The rules under test are written out here, so the spec states them independently of the code. */
const HEADCOUNT = { weekday: 4, weekend: 2 };
const PRESETS = ['05:00-13:00', '09:00-17:00', '13:00-21:00'];

type Shift = typeof schema.shifts.$inferSelect;
type TimeOff = typeof schema.timeOff.$inferSelect;

const zoned = (at: Date, timeZone: string) => Temporal.Instant.fromEpochMilliseconds(at.getTime()).toZonedDateTimeISO(timeZone);
const localDate = (at: Date, zone: string) => zoned(at, zone).toPlainDate().toString();
const localTime = (at: Date, zone: string) => zoned(at, zone).toPlainTime().toString({ smallestUnit: 'minute' });
const plusDays = (date: string, days: number) => Temporal.PlainDate.from(date).add({ days }).toString();
const mondayOf = (date: string) => plusDays(date, 1 - Temporal.PlainDate.from(date).dayOfWeek);
const covers = (record: TimeOff, date: string) => record.startDate <= date && date <= record.endDate;

/** Every local date a shift is worked on; ending exactly at midnight doesn't reach the next one. */
function datesTouched(shift: Shift, zone: string) {
  const first = localDate(shift.startsAt, zone);
  const last = localDate(new Date(shift.endsAt.getTime() - 1), zone);
  return first === last ? [first] : [first, last];
}

/** Scheduled hours: overlapping time counts once, and nothing is taken off for lunch. */
function scheduledHours(list: Shift[]) {
  const periods: [number, number][] = [];
  for (const shift of [...list].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime())) {
    const [from, to] = [shift.startsAt.getTime(), shift.endsAt.getTime()];
    const last = periods.at(-1);
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else periods.push([from, to]);
  }
  return periods.reduce((sum, [from, to]) => sum + (to - from) / 3_600_000, 0);
}

async function load() {
  const [warehouses, users, shifts, timeOff, userStatuses] = await Promise.all([
    db.select().from(schema.warehouseCodes),
    db.select().from(schema.users),
    db.select().from(schema.shifts),
    db.select().from(schema.timeOff),
    db.select().from(schema.userStatuses),
  ]);
  return { warehouses, users, shifts, timeOff, userStatuses };
}

/** Noon in Reno on each day of the week the clocks go back, plus an evening that is already tomorrow in UTC. */
const SEED_TIMES = [
  '2026-10-26T19:00:00Z',
  '2026-10-27T19:00:00Z',
  '2026-10-28T19:00:00Z',
  '2026-10-29T19:00:00Z',
  '2026-10-30T19:00:00Z',
  '2026-10-31T19:00:00Z',
  '2026-11-01T20:00:00Z',
  '2026-11-18T06:30:00Z',
];

describe.each(SEED_TIMES)('the schedule seeded at %s', (seededAt) => {
  const now = new Date(seededAt);
  let data: Awaited<ReturnType<typeof load>>;

  beforeAll(async () => {
    await resetDatabase();
    await seedDatabase(db, { now });
    data = await load();
  }, 60_000);

  /** Each site with its own "today", its staff and its shifts. */
  const sites = () =>
    data.warehouses.map((warehouse) => {
      const zone = warehouse.timezone;
      const today = localDate(now, zone);
      const shifts = data.shifts.filter((s) => s.warehouseId === warehouse.id);
      const staff = data.users.filter((u) => u.warehouseId === warehouse.id && u.roles.join() === 'Warehouse');
      const week = Array.from({ length: 7 }, (_, i) => plusDays(mondayOf(today), i));
      const shiftsOn = (date: string) => shifts.filter((s) => localDate(s.startsAt, zone) === date);
      const isOff = (userId: string, date: string) => data.timeOff.some((t) => t.userId === userId && covers(t, date));
      return { warehouse, zone, today, shifts, staff, week, shiftsOn, isOff };
    });

  it('puts both sites in their time zones, each with staff', () => {
    expect(Object.fromEntries(sites().map((s) => [s.warehouse.name, s.zone]))).toEqual({
      'Reno Distribution Center': 'America/Los_Angeles',
      'Salt Lake Cross-Dock': 'America/Denver',
    });
    expect(sites().map((s) => s.staff.length)).toEqual([5, 5]);
  });

  it('gives each site’s staff a mix of current statuses, including someone working', () => {
    for (const { staff } of sites()) {
      const statuses = new Set(staff.map((u) => data.userStatuses.find((s) => s.userId === u.id)?.status ?? 'off'));
      expect(statuses.size).toBeGreaterThan(1);
      expect(statuses).toContain('on_shift');
    }
  });

  it('schedules only regular warehouse staff, at their own site, for no more than 12 hours at a time', () => {
    for (const { shifts, staff } of sites()) {
      const ids = new Set(staff.map((u) => u.id));
      expect(shifts.filter((s) => !ids.has(s.userId))).toEqual([]);
      expect(shifts.filter((s) => s.endsAt.getTime() - s.startsAt.getTime() > 12 * 3_600_000)).toEqual([]);
    }
  });

  it('keeps shifts and time off between 14 days before today and 14 days after, reaching both ends', () => {
    for (const { shifts, staff, zone, today } of sites()) {
      const [first, last] = [plusDays(today, -14), plusDays(today, 14)];
      const dates = shifts.map((s) => localDate(s.startsAt, zone)).sort();
      expect(dates[0] >= first && dates[0] <= plusDays(today, -12)).toBe(true);
      expect(dates.at(-1)! <= last && dates.at(-1)! >= plusDays(today, 12)).toBe(true);
      const records = data.timeOff.filter((t) => staff.some((u) => u.id === t.userId));
      expect(records.filter((t) => t.startDate < first || t.endDate > last)).toEqual([]);
    }
  });

  it('marks nobody sick ahead of time', () => {
    for (const { staff, today } of sites()) {
      const sick = data.timeOff.filter((t) => t.type === 'sick' && staff.some((u) => u.id === t.userId));
      expect(sick.filter((t) => t.endDate > today)).toEqual([]);
    }
  });

  it('has vacation and leave still to come', () => {
    const today = sites()[0].today;
    for (const type of ['vacation', 'leave'] as const) {
      expect(data.timeOff.some((t) => t.type === type && t.endDate > today)).toBe(true);
    }
  });

  it('never puts a shift on its owner’s vacation or leave, even by running past midnight', () => {
    for (const { shifts, zone } of sites()) {
      const clashes = shifts.filter((s) =>
        datesTouched(s, zone).some((date) =>
          data.timeOff.some((t) => t.type !== 'sick' && t.userId === s.userId && covers(t, date)),
        ),
      );
      expect(clashes).toEqual([]);
    }
  });

  it('this week at each site has a double and a shift with custom hours', () => {
    for (const { week, shiftsOn, zone } of sites()) {
      const thisWeek = week.flatMap(shiftsOn);
      const perPersonDay = week.flatMap((date) => {
        const owners = shiftsOn(date).map((s) => s.userId);
        return owners.filter((id, i) => owners.indexOf(id) !== i);
      });
      expect(perPersonDay.length).toBeGreaterThan(0);
      expect(thisWeek.some((s) => !PRESETS.includes(`${localTime(s.startsAt, zone)}-${localTime(s.endsAt, zone)}`))).toBe(true);
    }
  });

  it('this week at each site has someone over 40 hours', () => {
    for (const { week, shiftsOn, staff } of sites()) {
      const thisWeek = week.flatMap(shiftsOn);
      expect(staff.some((u) => scheduledHours(thisWeek.filter((s) => s.userId === u.id)) > 40)).toBe(true);
    }
  });

  it('at each site, someone is sick today and still has a shift today', () => {
    for (const { shiftsOn, today } of sites()) {
      const sickWithShift = shiftsOn(today).filter((s) =>
        data.timeOff.some((t) => t.type === 'sick' && t.userId === s.userId && covers(t, today)),
      );
      expect(sickWithShift.length).toBeGreaterThan(0);
    }
  });

  it('this week at each site has a short day, and also a day that is covered', () => {
    for (const { week, shiftsOn, isOff } of sites()) {
      const short = week.map((date) => {
        const present = new Set(shiftsOn(date).filter((s) => !isOff(s.userId, date)).map((s) => s.userId));
        const weekend = Temporal.PlainDate.from(date).dayOfWeek > 5;
        return present.size < (weekend ? HEADCOUNT.weekend : HEADCOUNT.weekday);
      });
      expect(short).toContain(true);
      expect(short).toContain(false);
    }
  });
});
