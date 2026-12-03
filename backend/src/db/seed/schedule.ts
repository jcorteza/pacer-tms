import type { Tx } from '../db.js';
import { shifts, timeOff, userStatuses } from '../schema.js';

/**
 * Sample schedules, time off and current statuses. Time off and status stand in for third-party
 * integrations (an HR system such as Workday); this seed is the only thing that writes them.
 */

const DAYS_EACH_SIDE = 14;

const PRESETS = { E: ['05:00', '13:00'], M: ['09:00', '17:00'], L: ['13:00', '21:00'] } as const;
type Preset = keyof typeof PRESETS;

/** One row per worker, Monday to Sunday. Together they cover 4 people on weekdays and 2 at weekends. */
const ROTA: (Preset | '-')[][] = [
  ['E', 'E', 'E', 'E', 'E', '-', '-'],
  ['E', 'E', 'M', 'M', '-', 'M', '-'],
  ['M', 'M', 'M', '-', 'M', '-', 'M'],
  ['L', '-', 'L', 'L', 'L', 'L', '-'],
  ['-', 'L', '-', 'L', 'L', '-', 'L'],
];
const STATUSES = ['on_shift', 'lunch', 'break', 'training', 'off'] as const;

/** Time off as [worker, type, first day, last day], in days from today. Sick days are never in the future. */
const TIME_OFF = [
  [1, 'sick', -8, -8],
  [3, 'vacation', -10, -9],
  [2, 'vacation', 8, 10],
  [4, 'leave', 11, 11],
] as const;

type Draft = { worker: number; date: Temporal.PlainDate; from: string; to: string };
type Off = { worker: number; type: 'vacation' | 'sick' | 'leave'; start: Temporal.PlainDate; end: Temporal.PlainDate };

const preset = (worker: number, date: Temporal.PlainDate, code: Preset): Draft => ({
  worker,
  date,
  from: PRESETS[code][0],
  to: PRESETS[code][1],
});
const covers = (off: Off, date: Temporal.PlainDate) =>
  Temporal.PlainDate.compare(off.start, date) <= 0 && Temporal.PlainDate.compare(date, off.end) <= 0;

/** The shifts and time off for one site's five workers, around `today` on its clock. */
function planSite(today: Temporal.PlainDate) {
  const monday = today.subtract({ days: today.dayOfWeek - 1 });
  const inThisWeek = (date: Temporal.PlainDate) => date.since(monday).days >= 0 && date.since(monday).days < 7;

  const drafts: Draft[] = [];
  for (let offset = -DAYS_EACH_SIDE; offset <= DAYS_EACH_SIDE; offset++) {
    const date = today.add({ days: offset });
    ROTA.forEach((week, worker) => {
      const code = week[date.dayOfWeek - 1];
      if (code !== '-') drafts.push(preset(worker, date, code));
    });
  }

  // This week: the first worker takes a double on Monday (taking them past 40h), the second works custom hours on Wednesday.
  drafts.push(preset(0, monday, 'L'));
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
  return { shifts: worked, timeOff: off };
}

export async function seedSchedule(
  tx: Tx,
  now: Date,
  warehouses: { id: number; timezone: string }[],
  workers: { id: string; warehouseId: number | null }[],
) {
  for (const warehouse of warehouses) {
    const team = workers.filter((w) => w.warehouseId === warehouse.id);
    const instant = Temporal.Instant.fromEpochMilliseconds(now.getTime());
    const plan = planSite(instant.toZonedDateTimeISO(warehouse.timezone).toPlainDate());
    const at = (date: Temporal.PlainDate, time: string) =>
      new Date(date.toPlainDateTime(time).toZonedDateTime(warehouse.timezone).epochMilliseconds);

    await tx.insert(shifts).values(
      plan.shifts.map((s) => ({
        userId: team[s.worker].id,
        warehouseId: warehouse.id,
        startsAt: at(s.date, s.from),
        endsAt: at(s.date, s.to),
      })),
    );
    await tx.insert(timeOff).values(
      plan.timeOff.map((o) => ({ userId: team[o.worker].id, type: o.type, startDate: o.start.toString(), endDate: o.end.toString() })),
    );
    await tx.insert(userStatuses).values(team.map((person, i) => ({ userId: person.id, status: STATUSES[i] })));
  }
}
