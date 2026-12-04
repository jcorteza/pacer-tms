/** Calendar dates are `YYYY-MM-DD` strings; instants are read on the warehouse's clock, never the browser's. */
import { Temporal } from 'temporal-polyfill'

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

export const addDays = (date: string, days: number) => Temporal.PlainDate.from(date).add({ days }).toString()

/** Whether the text is a real `YYYY-MM-DD` date; 2026-02-30 isn't one. */
export function isDate(value: string | null): value is string {
  if (value === null || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  try {
    Temporal.PlainDate.from(value)
    return true
  } catch {
    return false
  }
}

/** 1 for Monday to 7 for Sunday. */
export const weekday = (date: string) => Temporal.PlainDate.from(date).dayOfWeek

export const weekStartOf = (date: string) => addDays(date, 1 - weekday(date))

export const weekDates = (weekStart: string) => Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))

export const zoned = (instant: string, timeZone: string) => Temporal.Instant.from(instant).toZonedDateTimeISO(timeZone)

export const localDateOf = (instant: string, timeZone: string) => zoned(instant, timeZone).toPlainDate().toString()

export const localTimeOf = (instant: string, timeZone: string) =>
  zoned(instant, timeZone).toPlainTime().toString({ smallestUnit: 'minute' })

export const todayIn = (timeZone: string, now: Date) => localDateOf(now.toISOString(), timeZone)

/** "Tue 17" */
export const dayName = (date: string) => `${DAYS[weekday(date) - 1]} ${Temporal.PlainDate.from(date).day}`

/** "16–22 Nov 2026", naming the month and year twice only when the range crosses them. */
export function rangeLabel(from: string, to: string) {
  const first = Temporal.PlainDate.from(from)
  const last = Temporal.PlainDate.from(to)
  const full = (d: Temporal.PlainDate) => `${d.day} ${MONTHS[d.month - 1]} ${d.year}`

  if (from === to) return full(first)
  if (first.year !== last.year) return `${full(first)} – ${full(last)}`
  if (first.month !== last.month) return `${first.day} ${MONTHS[first.month - 1]} – ${full(last)}`
  return `${first.day}–${full(last)}`
}

export const weekLabel = (weekStart: string) => rangeLabel(weekStart, addDays(weekStart, 6))
