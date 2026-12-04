/**
 * Unsaved edits to a week. Everything here is a pure function from one draft to the next, so Cancel is just
 * dropping the draft, and nothing reaches the server until the changes are saved.
 */
import { Temporal } from 'temporal-polyfill'
import type { PresetId, SaveChanges, ScheduleWeek, TimeOff } from '../../api/types.ts'
import { timeOffOn } from './availability.ts'
import { addDays, localDateOf, localTimeOf, weekDates, weekStartOf } from './dates.ts'
import { presetOf } from './presets.ts'

export const MAX_HOURS = 12
export const OVERRIDE_MAX_HOURS = 18

export type Times = { from: string; to: string }

export type DraftShift = Times & {
  /** Stable for a saved shift, so the same shift has the same key in any draft. */
  key: string
  /** Missing until saved. */
  id?: number
  userId: string
  date: string
  preset: PresetId
  /** The hours as saved. */
  original?: Times
  reason: string
  allowLong: boolean
  /** A saved shift this was copied from, whose logged reason the server reuses. */
  copiedFrom?: number
  /** The reason logged for a saved shift's adjusted hours. */
  adjustReason?: string | null
}

/** `null` while still to be reviewed. */
export type Decision = 'accept' | 'keep' | null

/** One person's day that copying last week would change. */
export type Overwrite = {
  key: string
  userId: string
  date: string
  current: DraftShift[]
  /** Empty when they didn't work that day last week. */
  copied: DraftShift[]
  decision: Decision
}

export type DateRange = { first: string; last: string }

/** What copying last week did. */
export type WeekCopy = {
  /** Nobody being copied had a shift last week. */
  nothing: boolean
  /** The week already matched wherever it could be copied to. */
  unchanged: boolean
  overwrites: Overwrite[]
  /** Days with time off that last week had a shift for. */
  timeOffSkipped: { userId: string; date: string }[]
  from: DateRange
  to: DateRange
}

export type Draft = {
  copy?: WeekCopy
  today: string
  /** The week on screen; copies may reach beyond it. */
  weekStart: string
  timeZone: string
  timeOff: TimeOff[]
  shifts: DraftShift[]
  /** The shifts as saved, to compare against. */
  saved: DraftShift[]
  added: number
}

/** The instants for clock times on `date` at the warehouse; an end at or before the start means the next day. */
export function toInstants(date: string, from: string, to: string, timeZone: string) {
  const instant = (day: Temporal.PlainDate, time: string) =>
    new Date(day.toPlainDateTime(time).toZonedDateTime(timeZone).epochMilliseconds).toISOString()
  const start = Temporal.PlainDate.from(date)
  return { startsAt: instant(start, from), endsAt: instant(to <= from ? start.add({ days: 1 }) : start, to) }
}

export const instantsOf = (draft: Draft, shift: DraftShift) => toInstants(shift.date, shift.from, shift.to, draft.timeZone)

export function hoursOf(draft: Draft, shift: DraftShift) {
  const { startsAt, endsAt } = instantsOf(draft, shift)
  return (Date.parse(endsAt) - Date.parse(startsAt)) / 3_600_000
}

export const isShiftAdjusted = (shift: DraftShift) => {
  const preset = presetOf(shift.preset)
  return shift.from !== preset.from || shift.to !== preset.to
}

/** New, or with hours different from what's saved. */
export const isDirty = (shift: DraftShift) =>
  !shift.original || shift.from !== shift.original.from || shift.to !== shift.original.to

const savedShifts = (week: ScheduleWeek, timeZone: string) =>
  week.shifts.map((s): DraftShift => {
    const times = { from: localTimeOf(s.startsAt, timeZone), to: localTimeOf(s.endsAt, timeZone) }
    return {
      key: `s${s.id}`,
      id: s.id,
      userId: s.userId,
      date: localDateOf(s.startsAt, timeZone),
      preset: s.preset,
      ...times,
      original: times,
      reason: '',
      allowLong: false,
      adjustReason: s.adjustReason,
    }
  })

/** Brings other weeks into the draft, so copies into them can see what's there. */
export function addWeeks(draft: Draft, weeks: ScheduleWeek[]): Draft {
  const known = new Set(draft.saved.map((s) => s.key))
  const added = weeks.flatMap((week) => savedShifts(week, draft.timeZone)).filter((s) => !known.has(s.key))
  return {
    ...draft,
    timeOff: [...draft.timeOff, ...weeks.flatMap((week) => week.timeOff)],
    shifts: [...draft.shifts, ...added],
    saved: [...draft.saved, ...added],
  }
}

export function newDraft(week: ScheduleWeek, today: string, others: ScheduleWeek[] = []): Draft {
  const timeZone = week.warehouse.timezone
  const saved = savedShifts(week, timeZone)
  const draft = { today, weekStart: week.weekStart, timeZone, timeOff: week.timeOff, shifts: saved, saved, added: 0 }
  return addWeeks(draft, others)
}

/** The shifts dated in the week on screen. */
export function weekShifts(draft: Draft) {
  const dates = weekDates(draft.weekStart)
  return draft.shifts.filter((s) => dates.includes(s.date))
}

/** The days a shift can be copied to: the 7 after it, never earlier than today. */
export function copyTargets(source: string, today: string) {
  const next = addDays(source, 1)
  const first = next > today ? next : today
  return Array.from({ length: 7 }, (_, i) => addDays(first, i))
}

/** The other weeks that copies from the week on screen can reach. */
export function weeksInReach(weekStart: string, today: string) {
  const reach = weekDates(weekStart).flatMap((source) => copyTargets(source, today))
  return [...new Set(reach.map(weekStartOf))].filter((start) => start !== weekStart).sort()
}

export const shiftsOn = (draft: Draft, userId: string, date: string) =>
  draft.shifts.filter((s) => s.userId === userId && s.date === date)

/** Whether someone can be given or have changed a shift that day. */
export const canWork = (draft: Draft, userId: string, date: string) =>
  date >= draft.today && !timeOffOn(draft.timeOff, userId, date)

const hasPreset = (draft: Draft, userId: string, date: string, preset: PresetId) =>
  shiftsOn(draft, userId, date).some((s) => s.preset === preset)

function append(draft: Draft, shift: Omit<DraftShift, 'key'>): Draft {
  const added = draft.added + 1
  return { ...draft, added, shifts: [...draft.shifts, { ...shift, key: `n${added}` }] }
}

export function addShift(draft: Draft, userId: string, date: string, preset: PresetId): Draft {
  if (!canWork(draft, userId, date) || hasPreset(draft, userId, date, preset)) return draft
  const { from, to } = presetOf(preset)
  return append(draft, { userId, date, preset, from, to, reason: '', allowLong: false })
}

export const removeShift = (draft: Draft, key: string): Draft => ({
  ...draft,
  shifts: draft.shifts.filter((s) => s.key !== key),
})

const update = (draft: Draft, key: string, changes: Partial<DraftShift>): Draft => ({
  ...draft,
  shifts: draft.shifts.map((s) => (s.key === key ? { ...s, ...changes } : s)),
})

// Hours changed by hand are no longer a copy of anything.
export const adjustShift = (draft: Draft, key: string, from: string, to: string) =>
  update(draft, key, { from, to, copiedFrom: undefined })

export function resetShift(draft: Draft, key: string) {
  const { from, to } = presetOf(draft.shifts.find((s) => s.key === key)!.preset)
  return update(draft, key, { from, to, reason: '', allowLong: false, copiedFrom: undefined })
}

export const setReason = (draft: Draft, key: string, reason: string, allowLong?: boolean) =>
  update(draft, key, allowLong === undefined ? { reason } : { reason, allowLong })

/** What stops each shift being saved, by its key. */
export function draftProblems(draft: Draft) {
  const problems: Record<string, string> = {}
  for (const shift of draft.shifts.filter(isDirty)) {
    const hours = hoursOf(draft, shift)
    if (hours > OVERRIDE_MAX_HOURS) problems[shift.key] = `A shift can’t be longer than ${OVERRIDE_MAX_HOURS}h.`
    else if (hours > MAX_HOURS && !shift.allowLong) problems[shift.key] = `Shifts over ${MAX_HOURS}h need to be allowed.`
    else if (isShiftAdjusted(shift) && !shift.reason.trim() && shift.copiedFrom === undefined)
      problems[shift.key] = 'Enter a reason.'
  }
  return problems
}

export function changesOf(draft: Draft): SaveChanges {
  /** Only what applies to these hours is sent. */
  const details = (shift: DraftShift) => ({
    ...instantsOf(draft, shift),
    ...(isShiftAdjusted(shift) && shift.reason.trim() ? { reason: shift.reason.trim() } : {}),
    ...(hoursOf(draft, shift) > MAX_HOURS && shift.allowLong ? { allowLongShift: true } : {}),
  })
  const kept = new Set(draft.shifts.map((s) => s.id))

  return {
    create: draft.shifts
      .filter((s) => s.id === undefined)
      .map((s) => ({
        userId: s.userId,
        preset: s.preset,
        ...details(s),
        ...(s.copiedFrom === undefined ? {} : { copiedFrom: s.copiedFrom }),
      })),
    update: draft.shifts.filter((s) => s.id !== undefined && isDirty(s)).map((s) => ({ id: s.id!, ...details(s) })),
    delete: draft.saved.filter((s) => !kept.has(s.id)).map((s) => s.id!),
  }
}

export function changeCount(draft: Draft) {
  const { create, update: updated, delete: removed } = changesOf(draft)
  return create.length + updated.length + removed.length
}

/** Saved shifts taken off the week on screen and not put back on the same preset, still shown until saved. */
export function removedShifts(draft: Draft) {
  const dates = weekDates(draft.weekStart)
  const kept = new Set(draft.shifts.map((s) => s.key))
  return draft.saved.filter(
    (s) => dates.includes(s.date) && !kept.has(s.key) && !hasPreset(draft, s.userId, s.date, s.preset),
  )
}

export const restoreShift = (draft: Draft, key: string): Draft => ({
  ...draft,
  shifts: [...draft.shifts, draft.saved.find((s) => s.key === key)!],
})

/** Removed by hand: those an overwrite takes off are undone on its card instead. */
export const removedByHand = (draft: Draft) =>
  removedShifts(draft).filter(
    (s) => !draft.copy?.overwrites.some((o) => o.decision !== 'keep' && o.current.some((c) => c.key === s.key)),
  )

/** The days whose shifts differ between two drafts. */
export function changedDates(before: Draft, after: Draft) {
  const onlyIn = (a: Draft, b: Draft) => a.shifts.filter((s) => !b.shifts.includes(s))
  return [...new Set([...onlyIn(before, after), ...onlyIn(after, before)].map((s) => s.date))].sort()
}

/** A copy of a shift on another day. A saved, untouched original keeps its reason on the server. */
export function copyTo(draft: Draft, source: DraftShift, date: string): Draft {
  const { userId, preset, from, to, reason } = source
  const long = hoursOf(draft, source) > MAX_HOURS
  const copiedFrom = source.id !== undefined && !isDirty(source) ? source.id : source.copiedFrom
  // A saved long shift was already allowed.
  const allowLong = long && (source.allowLong || !isDirty(source))
  return append(draft, { userId, date, preset, from, to, reason, allowLong, copiedFrom })
}

/** One employee: what's on `source` replaces everything on each picked day they can work. */
export function copyDays(draft: Draft, userId: string, source: string, targets: string[]) {
  const shifts = shiftsOn(draft, userId, source)
  return targets
    .filter((date) => date > source && canWork(draft, userId, date))
    .reduce((next, date) => {
      const cleared = { ...next, shifts: next.shifts.filter((s) => s.userId !== userId || s.date !== date) }
      return shifts.reduce((copied, shift) => copyTo(copied, shift, date), cleared)
    }, draft)
}

const overlaps = (draft: Draft, a: DraftShift, b: DraftShift) => {
  const [first, second] = [instantsOf(draft, a), instantsOf(draft, b)]
  return first.startsAt < second.endsAt && second.startsAt < first.endsAt
}

/**
 * The team: each person on the block gets their shift on the picked days, unless that day they already have
 * the preset or work any of the same hours.
 */
export function copyShift(draft: Draft, source: string, preset: PresetId, targets: string[]) {
  const block = draft.shifts.filter((s) => s.date === source && s.preset === preset)
  let next = draft
  for (const date of targets.filter((target) => target > source)) {
    for (const shift of block) {
      const free =
        canWork(next, shift.userId, date) &&
        !hasPreset(next, shift.userId, date, preset) &&
        !shiftsOn(next, shift.userId, date).some((other) => overlaps(next, { ...shift, date }, other))
      if (free) next = copyTo(next, shift, date)
    }
  }
  return next
}

/** "Early and Mid overlap from 09:00 to 13:00." for each pair of a person's shifts that share hours. */
export function overlapWarnings(draft: Draft, userId: string, date: string) {
  const list = [...shiftsOn(draft, userId, date)].sort((a, b) => a.from.localeCompare(b.from))
  return list.flatMap((first, i) =>
    list.slice(i + 1).flatMap((second) => {
      if (!overlaps(draft, first, second)) return []
      const [a, b] = [instantsOf(draft, first), instantsOf(draft, second)]
      const start = localTimeOf(a.startsAt > b.startsAt ? a.startsAt : b.startsAt, draft.timeZone)
      const end = localTimeOf(a.endsAt < b.endsAt ? a.endsAt : b.endsAt, draft.timeZone)
      return [`${presetOf(first.preset).name} and ${presetOf(second.preset).name} overlap from ${start} to ${end}.`]
    }),
  )
}

export const asShift = (draft: Draft, s: DraftShift) => ({ userId: s.userId, preset: s.preset, ...instantsOf(draft, s) })

/** The week on screen's shifts shaped like the server's, for its totals and calendar. */
export const asShifts = (draft: Draft) => weekShifts(draft).map((s, i) => ({ id: s.id ?? -i - 1, ...asShift(draft, s) }))

