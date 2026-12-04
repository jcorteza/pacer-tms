import { localDateOf, rangeLabel } from '../pages/schedule/dates.ts'

const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' })

/** "$16,780.00" from a decimal amount such as "16780.00". */
export const moneyLabel = (amount: string) => money.format(Number(amount))

/** The viewer's own calendar date for an instant, as "15 Nov 2026". */
export function dateLabel(instant: string) {
  const date = localDateOf(instant, Intl.DateTimeFormat().resolvedOptions().timeZone)
  return rangeLabel(date, date)
}
