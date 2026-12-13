import { Temporal } from 'temporal-polyfill'
import { localDateOf, rangeLabel, zoned } from '../pages/schedule/dates.ts'

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

/** "$16,780.00" from a decimal amount such as "16780.00". */
export const moneyLabel = (amount: string) => money.format(Number(amount))

/** The time zone of whoever is looking: delivery and shipment times are always read on their own clock. */
export const viewerZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

/** The viewer's own calendar date for an instant, as "15 Nov 2026". */
export function dateLabel(instant: string, timeZone = viewerZone()) {
  const date = localDateOf(instant, timeZone)
  return rangeLabel(date, date)
}

/** The viewer's own date and time for an instant, as "19 Nov 2026, 2:30 PM PST". */
export function dateTimeLabel(instant: string, timeZone = viewerZone()) {
  const time = new Intl.DateTimeFormat('en-US', { timeZone, hour: 'numeric', minute: '2-digit', timeZoneName: 'short' }).format(new Date(instant))
  return `${dateLabel(instant, timeZone)}, ${time}`
}

/** What a date-time input holds for an instant: the viewer's clock reading, as "2026-11-19T14:30". */
export const toInputValue = (instant: string, timeZone = viewerZone()) =>
  zoned(instant, timeZone).toPlainDateTime().toString({ smallestUnit: 'minute' })

/** The instant a date-time input's value means on the viewer's clock, for sending to the API. */
export const fromInputValue = (value: string, timeZone = viewerZone()) =>
  new Date(Temporal.PlainDateTime.from(value).toZonedDateTime(timeZone).epochMilliseconds).toISOString()

const CONTAINER_PLURALS: Record<string, string> = { box: 'boxes', crate: 'crates', pallet: 'pallets' }

/** A count of packed units as "1 pallet", "2 crates" or "10 boxes"; goods that ship alone are just the number. */
export function unitsLabel(count: number, container: string) {
  if (container === 'alone') return String(count)
  return `${count} ${count === 1 ? container : (CONTAINER_PLURALS[container] ?? container)}`
}

/** What a shipment carries: "3 pallets of Insulated bottles", or for goods that ship alone "24 Oak side table". */
export const contentsLabel = (count: number, container: string, name: string) =>
  container === 'alone' ? `${count} ${name}` : `${unitsLabel(count, container)} of ${name}`

export const DAY_MS = 24 * 3_600_000

const days = (count: number) => `${count} ${count === 1 ? 'day' : 'days'}`

/** How far off a deadline is, in words: "in 28 days", "due today" or "Overdue by 7 days". */
export function dueLabel(deadline: string, now = new Date()) {
  const left = new Date(deadline).getTime() - now.getTime()
  if (left >= 0) return left < DAY_MS ? 'due today' : `in ${days(Math.ceil(left / DAY_MS))}`
  const late = Math.floor(-left / DAY_MS)
  return late === 0 ? 'Overdue by less than a day' : `Overdue by ${days(late)}`
}
