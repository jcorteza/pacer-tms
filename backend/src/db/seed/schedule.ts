import { PRESETS, type PresetId } from '../../schedule/presets.js';
import type { Tx } from '../db.js';
import { shifts, statusChangeLog, timeOff, userStatuses } from '../schema.js';

/**
 * Sample schedules, time off and current statuses. Time off and status stand in for third-party
 * integrations (an HR system such as Workday); this seed is the only thing that writes them.
 */

/** Whole weeks are seeded, this one and this many either side, so no seeded week is half empty. */
const WEEKS_EACH_SIDE = 2;

/** People each preset needs, as the schedule shows them. */
const NEEDED = {
  weekday: { early: 2, mid: 1, late: 1 },
  weekend: { early: 1, mid: 0, late: 1 },
} as const satisfies Record<string, Record<PresetId, number>>;

/** Open slots a week is left with at most, so there is something to fill without every day looking short. */
const MAX_OPEN = { slots: 3, days: 2 };

const CODES = { E: 'early', M: 'mid', L: 'late' } as const satisfies Record<string, PresetId>;
type Code = keyof typeof CODES;

/**
 * One row per worker, Monday to Sunday. Together they fill each preset's needs: 2 Early, 1 Mid and 1 Late
 * on weekdays; 1 Early and 1 Late at weekends.
 */
const ROTA: (Code | '-')[][] = [
  ['E', 'E', 'E', 'E', 'E', '-', '-'],
  ['E', 'E', 'M', '-', 'E', 'E', '-'],
  ['M', 'M', 'E', 'E', '-', '-', 'E'],
  ['L', '-', 'L', 'L', 'M', '-', 'L'],
  ['-', 'L', '-', 'M', 'L', 'L', '-'],
];
const STATUSES = ['on_shift', 'lunch', 'break', 'training', 'off'] as const;

/** Time off as [worker, type, first day, last day], in days from today. Sick days are never in the future. */
const TIME_OFF = [
  [1, 'sick', -8, -8],
  [3, 'vacation', -10, -9],
  // Someone is away right now, so the Team page has dates to show.
  [3, 'vacation', -1, 1],
  [2, 'vacation', 8, 10],
  [4, 'leave', 11, 11],
] as const;

type Draft = { worker: number; date: Temporal.PlainDate; preset: PresetId; from: string; to: string };
type Off = { worker: number; type: 'vacation' | 'sick' | 'leave'; start: Temporal.PlainDate; end: Temporal.PlainDate };

const draftOf = (worker: number, date: Temporal.PlainDate, preset: PresetId): Draft => ({
  worker,
  date,
  preset,
  from: PRESETS[preset].from,
  to: PRESETS[preset].to,
});
const covers = (off: Off, date: Temporal.PlainDate) =>
  Temporal.PlainDate.compare(off.start, date) <= 0 && Temporal.PlainDate.compare(date, off.end) <= 0;

/**
 * Gives open slots to people who are free that day, those with the fewest shifts that week first, until the
 * week is within `MAX_OPEN`. Slots left by someone sick stay open before any others.
 */
function coverGaps(monday: Temporal.PlainDate, shifts: Draft[], off: Off[]) {
  const week = Array.from({ length: 7 }, (_, i) => monday.add({ days: i }));
  const isOff = (worker: number, date: Temporal.PlainDate) => off.some((o) => o.worker === worker && covers(o, date));
  const on = (date: Temporal.PlainDate) => shifts.filter((s) => s.date.equals(date));

  const gaps = week.flatMap((date) => {
    const needed = NEEDED[date.dayOfWeek > 5 ? 'weekend' : 'weekday'];
    const present = on(date).filter((s) => !isOff(s.worker, date));
    return (Object.keys(needed) as PresetId[]).flatMap((preset) => {
      const missing = Math.max(0, needed[preset] - present.filter((s) => s.preset === preset).length);
      const sick = on(date).some((s) => s.preset === preset && isOff(s.worker, date));
      return Array.from({ length: missing }, () => ({ date, preset, sick }));
    });
  });

  const leftOpen: Temporal.PlainDate[] = [];
  for (const { date, preset } of gaps.toSorted((a, b) => Number(b.sick) - Number(a.sick))) {
    const days = new Set([...leftOpen, date].map(String)).size;
    if (leftOpen.length < MAX_OPEN.slots && days <= MAX_OPEN.days) {
      leftOpen.push(date);
      continue;
    }
    const shiftsThisWeek = (worker: number) => shifts.filter((s) => s.worker === worker && week.some((d) => d.equals(s.date))).length;
    const [cover] = ROTA.map((_, worker) => worker)
      .filter((worker) => !isOff(worker, date) && !on(date).some((s) => s.worker === worker))
      .toSorted((a, b) => shiftsThisWeek(a) - shiftsThisWeek(b));
    if (cover !== undefined) shifts.push(draftOf(cover, date, preset));
  }
}

/** The shifts and time off for one site's five workers, around `today` on its clock. */
function planSite(today: Temporal.PlainDate) {
  const monday = today.subtract({ days: today.dayOfWeek - 1 });
  const inThisWeek = (date: Temporal.PlainDate) => date.since(monday).days >= 0 && date.since(monday).days < 7;

  const drafts: Draft[] = [];
  const mondays = Array.from({ length: WEEKS_EACH_SIDE * 2 + 1 }, (_, i) => monday.add({ weeks: i - WEEKS_EACH_SIDE }));
  for (const date of mondays.flatMap((start) => Array.from({ length: 7 }, (_, i) => start.add({ days: i })))) {
    ROTA.forEach((week, worker) => {
      const code = week[date.dayOfWeek - 1];
      if (code !== '-') drafts.push(draftOf(worker, date, CODES[code]));
    });
  }

  // This week: the first worker takes a double on Monday (taking them past 40h), the second has their Mid shift adjusted on Wednesday.
  drafts.push(draftOf(0, monday, 'late'));
  const wednesday = monday.add({ days: 2 });
  for (const draft of drafts) {
    if (draft.worker === 1 && inThisWeek(draft.date) && draft.date.equals(wednesday)) Object.assign(draft, { from: '07:00', to: '12:00' });
  }

  const off: Off[] = TIME_OFF.map(([worker, type, first, last]) => ({
    worker,
    type,
    start: today.add({ days: first }),
    end: today.add({ days: last }),
  }));

  // Someone working today calls in sick: their shift stays on the schedule.
  const sick = [1, 2, 3, 4].find((worker) => ROTA[worker][today.dayOfWeek - 1] !== '-')!;
  off.push({ worker: sick, type: 'sick', start: today, end: today });

  // Nobody is scheduled during vacation or leave.
  const worked = drafts.filter((d) => !off.some((o) => o.type !== 'sick' && o.worker === d.worker && covers(o, d.date)));
  for (const start of mondays) coverGaps(start, worked, off);
  return { shifts: worked, timeOff: off };
}

export async function seedSchedule(
  tx: Tx,
  now: Date,
  warehouses: { id: number; timezone: string; managerId: string }[],
  workers: { id: string; warehouseId: number | null }[],
) {
  for (const warehouse of warehouses) {
    const team = workers.filter((w) => w.warehouseId === warehouse.id);
    const instant = Temporal.Instant.fromEpochMilliseconds(now.getTime());
    const plan = planSite(instant.toZonedDateTimeISO(warehouse.timezone).toPlainDate());
    const at = (date: Temporal.PlainDate, time: string) =>
      new Date(date.toPlainDateTime(time).toZonedDateTime(warehouse.timezone).epochMilliseconds);

    const rows = await tx.insert(shifts).values(
      plan.shifts.map((s) => ({
        userId: team[s.worker].id,
        preset: s.preset,
        warehouseId: warehouse.id,
        startsAt: at(s.date, s.from),
        endsAt: at(s.date, s.to),
      })),
    ).returning();

    // Every adjusted shift has a logged reason, as one made through the API would; copying it reuses that reason.
    const adjusted = rows.filter((_, i) => {
      const { preset, from, to } = plan.shifts[i];
      return from !== PRESETS[preset].from || to !== PRESETS[preset].to;
    });
    await tx.insert(statusChangeLog).values(
      adjusted.map((shift) => ({
        entityType: 'shift',
        entityId: String(shift.id),
        action: 'create',
        description: `Adjusted ${PRESETS[shift.preset as PresetId].name} shift`,
        reason: 'Dock inspection',
        userId: warehouse.managerId,
        at: now,
      })),
    );
    await tx.insert(timeOff).values(
      plan.timeOff.map((o) => ({ userId: team[o.worker].id, type: o.type, startDate: o.start.toString(), endDate: o.end.toString() })),
    );
    await tx.insert(userStatuses).values(team.map((person, i) => ({ userId: person.id, status: STATUSES[i] })));
  }
}
