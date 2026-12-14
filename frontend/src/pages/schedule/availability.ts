/** Who is around: time off, current status and the headcount each day needs. */
import type { CurrentStatus, Shift, TimeOff, TimeOffType } from '../../api/types.ts'
import { localDateOf } from './dates.ts'
import { neededOn, PRESETS, type PerPreset } from './presets.ts'

export type Status = CurrentStatus | TimeOffType

/** The person's time off record covering `date`, if there is one. */
export const timeOffRecordOn = (timeOff: TimeOff[], userId: string, date: string) =>
  timeOff.find((t) => t.userId === userId && t.startDate <= date && date <= t.endDate)

export const timeOffOn = (timeOff: TimeOff[], userId: string, date: string) =>
  timeOffRecordOn(timeOff, userId, date)?.type ?? null

/** Time off covering today replaces the stored status. */
export const statusOn = (person: { id: string; currentStatus: CurrentStatus }, timeOff: TimeOff[], today: string): Status =>
  timeOffOn(timeOff, person.id, today) ?? person.currentStatus

/**
 * A day's staffing, by the shifts that start on it, leaving out anyone with time off. People count once however
 * many shifts they have; each preset also needs its own people, and the day is short while any slot is open.
 */
export function dayHeadcount(date: string, shifts: Pick<Shift, 'userId' | 'preset' | 'startsAt'>[], timeOff: TimeOff[], timeZone: string) {
  const working = shifts.filter((s) => localDateOf(s.startsAt, timeZone) === date && !timeOffOn(timeOff, s.userId, date))
  const people = (list: typeof working) => new Set(list.map((s) => s.userId)).size

  const needed = neededOn(date)
  const open = Object.fromEntries(
    PRESETS.map(({ id }) => [id, Math.max(0, needed[id] - people(working.filter((s) => s.preset === id)))]),
  ) as PerPreset
  const openCount = open.early + open.mid + open.late
  const count = people(working)
  const need = needed.early + needed.mid + needed.late
  const state = openCount > 0 ? ('short' as const) : count > need ? ('over' as const) : ('covered' as const)
  return { count, need, open, openCount, state }
}
