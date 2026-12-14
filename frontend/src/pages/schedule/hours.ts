/** Scheduled hours. Nothing is taken off for lunch: pay would come from clocking in and out. */
import type { Shift, TimeOff } from '../../api/types.ts'
import { localDateOf, weekDates, weekday } from './dates.ts'

type Times = Pick<Shift, 'startsAt' | 'endsAt'>

export const TARGET_HOURS = 40
const HOURS_PER_DAY_OFF = 8
const HOUR = 3_600_000

/** Total elapsed hours, counting any overlapping time once. */
export function scheduledHours(shifts: Times[]) {
  const periods = shifts
    .map((s) => [Date.parse(s.startsAt), Date.parse(s.endsAt)])
    .sort(([a], [b]) => a - b)

  let total = 0
  let countedUntil = 0
  for (const [start, end] of periods) {
    total += Math.max(0, end - Math.max(start, countedUntil))
    countedUntil = Math.max(countedUntil, end)
  }
  return total / HOUR
}

export const overtimeHours = (hours: number) => Math.max(0, hours - TARGET_HOURS)

/** The dates whose shifts take a week's running total past the target. */
export function overtimeDates(weekShifts: Times[], timeZone: string) {
  const dateOf = (shift: Times) => localDateOf(shift.startsAt, timeZone)
  const dates = [...new Set(weekShifts.map(dateOf))].sort()
  return dates.filter((date) => scheduledHours(weekShifts.filter((s) => dateOf(s) <= date)) > TARGET_HOURS)
}

/** Vacation and leave hours in the week: 8 for each weekday off. Sick days keep their shifts, so aren't here. */
export function timeOffHours(timeOff: TimeOff[], userId: string, weekStart: string) {
  const weekdays = weekDates(weekStart).filter((date) => weekday(date) <= 5)
  const hoursOf = (type: TimeOff['type']) =>
    weekdays.filter((date) =>
      timeOff.some((t) => t.userId === userId && t.type === type && t.startDate <= date && date <= t.endDate),
    ).length * HOURS_PER_DAY_OFF

  return { vacation: hoursOf('vacation'), leave: hoursOf('leave') }
}
