/** Who is around: time off, current status and the headcount each day needs. */
import type { CurrentStatus, Shift, TimeOff } from '../../api/types.ts'
import { localDateOf, weekday } from './dates.ts'

/** Fixed for now, the same at every site; the Configuration page will own this. */
const NEEDED = { weekday: 4, weekend: 2 }

export type Status = CurrentStatus | TimeOff['type']

export const timeOffOn = (timeOff: TimeOff[], userId: string, date: string) =>
  timeOff.find((t) => t.userId === userId && t.startDate <= date && date <= t.endDate)?.type ?? null

/** Time off covering today replaces the stored status. */
export const statusOn = (person: { id: string; currentStatus: CurrentStatus }, timeOff: TimeOff[], today: string): Status =>
  timeOffOn(timeOff, person.id, today) ?? person.currentStatus

/** People scheduled to start that day, counted once each, leaving out anyone with time off. */
export function dayHeadcount(date: string, shifts: Pick<Shift, 'userId' | 'startsAt'>[], timeOff: TimeOff[], timeZone: string) {
  const present = new Set(
    shifts
      .filter((s) => localDateOf(s.startsAt, timeZone) === date && !timeOffOn(timeOff, s.userId, date))
      .map((s) => s.userId),
  )
  const need = weekday(date) > 5 ? NEEDED.weekend : NEEDED.weekday
  const count = present.size
  const state = count < need ? ('short' as const) : count > need ? ('over' as const) : ('covered' as const)
  return { count, need, state, difference: Math.abs(count - need) }
}
