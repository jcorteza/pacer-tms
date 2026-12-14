/**
 * Copy last week: fills the draft from the week before the one on screen. Days with nothing on them are
 * filled straight away; days that would change something already scheduled wait for a decision.
 */
import type { PresetId } from '../../api/types.ts'
import { timeOffOn } from './availability.ts'
import { addDays, weekDates } from './dates.ts'
import { copyTo, type Decision, type Draft, type DraftShift, type Overwrite, shiftsOn } from './draft.ts'

const describeDay = (shifts: DraftShift[]) =>
  shifts
    .map((s) => `${s.preset} ${s.from} ${s.to}`)
    .sort()
    .join()

const replaceDay = (draft: Draft, userId: string, date: string, shifts: DraftShift[]): Draft => ({
  ...draft,
  shifts: [...draft.shifts.filter((s) => s.userId !== userId || s.date !== date), ...shifts],
})

/** What the calendar shows for a decision. While undecided that's the copy, or what's there if the copy is nothing. */
function shownFor({ current, copied }: Overwrite, decision: Decision) {
  if (decision === 'keep') return current
  if (decision === 'accept') return copied
  return copied.length > 0 ? copied : current
}

/** The week before must already be loaded into the draft. */
export function copyLastWeek(draft: Draft, userIds: string[]): Draft {
  const dates = weekDates(draft.weekStart).filter((date) => date >= draft.today)
  const to = { first: dates[0], last: dates[dates.length - 1] }
  const from = { first: addDays(to.first, -7), last: addDays(to.last, -7) }

  const lastWeek = weekDates(addDays(draft.weekStart, -7))
  const source = draft.saved.filter((s) => userIds.includes(s.userId) && lastWeek.includes(s.date))
  const overwrites: Overwrite[] = []
  const timeOffSkipped: { userId: string; date: string }[] = []
  let next = draft

  // With nothing last week, every shift this week would otherwise be listed for removal.
  for (const date of source.length > 0 ? dates : []) {
    for (const userId of userIds) {
      const originals = source.filter((s) => s.userId === userId && s.date === addDays(date, -7))

      if (timeOffOn(draft.timeOff, userId, date)) {
        if (originals.length > 0) timeOffSkipped.push({ userId, date })
        continue
      }

      const current = shiftsOn(next, userId, date)
      if (describeDay(current) === describeDay(originals)) continue

      const cleared = replaceDay(next, userId, date, [])
      const withCopies = originals.reduce((copied, shift) => copyTo(copied, shift, date), cleared)
      if (current.length === 0) {
        next = withCopies
        continue
      }

      const overwrite: Overwrite = {
        key: `${userId} ${date}`,
        userId,
        date,
        current,
        copied: shiftsOn(withCopies, userId, date),
        decision: null,
      }
      overwrites.push(overwrite)
      // `added` carries on from the copies even if they aren't shown, so their keys stay theirs.
      next = replaceDay(withCopies, userId, date, shownFor(overwrite, null))
    }
  }

  return { ...next, copy: { nothing: source.length === 0, unchanged: next === draft, overwrites, timeOffSkipped, from, to } }
}

/** Accepts or keeps one overwrite; `null` puts it back to review. */
export function decide(draft: Draft, key: string, decision: Decision): Draft {
  const overwrite = draft.copy?.overwrites.find((o) => o.key === key)
  if (!draft.copy || !overwrite) return draft

  const before = shownFor(overwrite, overwrite.decision)
  const after = shownFor(overwrite, decision)
  // Left alone when the day looks the same either way, so hand edits made while reviewing survive.
  const next = before === after ? draft : replaceDay(draft, overwrite.userId, overwrite.date, after)
  const overwrites = draft.copy.overwrites.map((o) => (o.key === key ? { ...o, decision } : o))
  return { ...next, copy: { ...draft.copy, overwrites } }
}

export const undecided = (draft: Draft) => draft.copy?.overwrites.filter((o) => o.decision === null) ?? []

export const acceptAll = (draft: Draft) => undecided(draft).reduce((next, o) => decide(next, o.key, 'accept'), draft)

export const undoAll = (draft: Draft) => (draft.copy?.overwrites ?? []).reduce((next, o) => decide(next, o.key, null), draft)

/** The overwrites that take someone off, or put them on, one preset on one day. */
export const overwritesOn = (draft: Draft, date: string, preset: PresetId) =>
  (draft.copy?.overwrites ?? []).filter((o) => o.date === date && [...o.current, ...o.copied].some((s) => s.preset === preset))

/** Whether a day (one person's, or anyone's) still has an overwrite to review. */
export const needsReview = (draft: Draft, date: string, userId?: string) =>
  undecided(draft).some((o) => o.date === date && (!userId || o.userId === userId))
