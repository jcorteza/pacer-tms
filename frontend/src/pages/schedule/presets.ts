/** The shortcuts shifts start from, and the people each needs. Fixed for now; the Configuration page will own them. */
import type { PresetId, Shift } from '../../api/types.ts'
import { localTimeOf, weekDates, weekday } from './dates.ts'

export const PRESETS: { id: PresetId; name: string; from: string; to: string }[] = [
  { id: 'early', name: 'Early', from: '05:00', to: '13:00' },
  { id: 'mid', name: 'Mid', from: '09:00', to: '17:00' },
  { id: 'late', name: 'Late', from: '13:00', to: '21:00' },
]

export type PerPreset = Record<PresetId, number>

/** The same at every site. */
const NEEDED: { weekday: PerPreset; weekend: PerPreset } = {
  weekday: { early: 2, mid: 1, late: 1 },
  weekend: { early: 1, mid: 0, late: 1 },
}

export const presetOf = (id: PresetId) => PRESETS.find((p) => p.id === id)!

export const neededOn = (date: string) => (weekday(date) > 5 ? NEEDED.weekend : NEEDED.weekday)

export function weekNeeds(weekStart: string) {
  const sum = (id: PresetId) => weekDates(weekStart).reduce((total, date) => total + neededOn(date)[id], 0)
  const needs = { early: sum('early'), mid: sum('mid'), late: sum('late') }
  return { ...needs, total: needs.early + needs.mid + needs.late }
}

/** Whether a shift's start or end clock time differs from its preset's, on the warehouse's clock. */
export function isAdjusted(shift: Pick<Shift, 'preset' | 'startsAt' | 'endsAt'>, timeZone: string) {
  const { from, to } = presetOf(shift.preset)
  return localTimeOf(shift.startsAt, timeZone) !== from || localTimeOf(shift.endsAt, timeZone) !== to
}
