import { fromInputValue, toInputValue } from '../../components/format.ts'

const DAY_MS = 24 * 3_600_000

/** How a deadline is being moved: by a preset, or to a date typed in. */
export type Extension = { choice: '' | '7' | '14' | '30' | 'custom'; date: string }

/** The date of a moment on the viewer's clock, as a date input holds it. */
export const dateOf = (moment: string) => toInputValue(moment).slice(0, 10)

/** The moment the deadline would become: a preset is that many days on, to the second; a typed date keeps the time of day. */
export function newDeadlineOf(deadline: string, { choice, date }: Extension) {
  if (choice === '' || choice === 'custom') return fromInputValue(`${date}T${toInputValue(deadline).slice(11)}`)
  return new Date(new Date(deadline).getTime() + Number(choice) * DAY_MS).toISOString()
}
