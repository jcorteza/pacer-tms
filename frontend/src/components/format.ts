import { localDateOf, rangeLabel } from '../pages/schedule/dates.ts'

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

/** "$16,780.00" from a decimal amount such as "16780.00". */
export const moneyLabel = (amount: string) => money.format(Number(amount))

/** The viewer's own calendar date for an instant, as "15 Nov 2026". */
export function dateLabel(instant: string) {
  const date = localDateOf(instant, Intl.DateTimeFormat().resolvedOptions().timeZone)
  return rangeLabel(date, date)
}

/**
 * A delivery date is a calendar day, kept at noon UTC. It reads the same everywhere, so it is shown by its UTC
 * day and never the viewer's.
 */
export const calendarDay = (instant: string) => new Date(instant).toISOString().slice(0, 10)

/** "18 Nov 2026" */
export const calendarDayLabel = (instant: string) => rangeLabel(calendarDay(instant), calendarDay(instant))

/** The instant a day is kept as, for sending to the API. */
export const noonUtc = (day: string) => `${day}T12:00:00.000Z`
