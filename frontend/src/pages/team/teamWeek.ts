/** What the Team page shows about a reportee from this week's schedule at their warehouse. */
import type { Reportee, ScheduleWeek } from '../../api/types.ts'
import { type Status, statusOn, timeOffRecordOn } from '../schedule/availability.ts'
import { rangeLabel, todayIn } from '../schedule/dates.ts'
import { overtimeHours, scheduledHours } from '../schedule/hours.ts'

export type PersonWeek = {
  status: Status
  /** The days of the vacation or leave covering today. Being sick isn't given dates. */
  datesOut: string | null
  overtime: number
  /** The schedule's address for their week. */
  scheduleSearch: string
}

/** Null for someone who isn't on their warehouse's schedule. */
export function personWeek(person: Reportee, weeks: ScheduleWeek[], now: Date): PersonWeek | null {
  // Someone since moved can still be on an old warehouse's week, so the warehouse has to be theirs now.
  const week = weeks.find((w) => w.warehouse.id === person.warehouseId && w.staff.some((s) => s.id === person.id))
  if (!week) return null

  const member = week.staff.find((s) => s.id === person.id)!
  const today = todayIn(week.warehouse.timezone, now)
  const record = timeOffRecordOn(week.timeOff, person.id, today)

  return {
    status: statusOn(member, week.timeOff, today),
    datesOut: record && record.type !== 'sick' ? rangeLabel(record.startDate, record.endDate) : null,
    overtime: overtimeHours(scheduledHours(week.shifts.filter((s) => s.userId === person.id))),
    scheduleSearch: new URLSearchParams({
      warehouse: String(week.warehouse.id),
      week: week.weekStart,
      employee: person.id,
    }).toString(),
  }
}
