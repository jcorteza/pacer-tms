import { describe, expect, it } from 'vitest'
import { reno, renoWeek } from '../../test/schedule-fixtures.ts'
import {
  addShift,
  adjustShift,
  changesOf,
  copyDays,
  copyShift,
  draftProblems,
  newDraft,
  removeShift,
  resetShift,
  setReason,
  toInstants,
} from './draft.ts'

/** "Today" is Tue 17 Nov 2026. */
const TODAY = '2026-11-17'
const WED = '2026-11-18'
const THU = '2026-11-19'
const SAT = '2026-11-21'
const SUN = '2026-11-22'
const RENO = 'America/Los_Angeles'

const start = () => newDraft(renoWeek, TODAY)
type Draft = ReturnType<typeof start>
const of = (draft: Draft, userId: string, date: string) =>
  draft.shifts
    .filter((s) => s.userId === userId && s.date === date)
    .map((s) => `${s.preset} ${s.from}–${s.to}`)
    .sort()
const find = (draft: Draft, userId: string, date: string, preset: string) =>
  draft.shifts.find((s) => s.userId === userId && s.date === date && s.preset === preset)!
const nothing = { create: [], update: [], delete: [] }

describe('toInstants', () => {
  it.each([
    ['05:00', '13:00', RENO, '2026-11-18T13:00:00.000Z', '2026-11-18T21:00:00.000Z'],
    ['05:00', '13:00', 'America/Denver', '2026-11-18T12:00:00.000Z', '2026-11-18T20:00:00.000Z'],
    ['18:00', '02:00', RENO, '2026-11-19T02:00:00.000Z', '2026-11-19T10:00:00.000Z'],
    ['16:00', '00:00', RENO, '2026-11-19T00:00:00.000Z', '2026-11-19T08:00:00.000Z'],
  ])('reads %s to %s in %s', (from, to, zone, startsAt, endsAt) => {
    expect(toInstants(WED, from, to, zone)).toEqual({ startsAt, endsAt })
  })
})

describe('a draft', () => {
  it('starts with no changes', () => {
    expect(changesOf(start())).toEqual(nothing)
  })

  it('adds a preset as a new shift at its hours', () => {
    const draft = addShift(start(), 's-ben', SAT, 'early')

    expect(changesOf(draft).create).toEqual([
      { userId: 's-ben', preset: 'early', startsAt: reno(SAT, '05:00'), endsAt: reno(SAT, '13:00') },
    ])
  })

  it('does not add a preset the person already has that day', () => {
    expect(changesOf(addShift(start(), 's-ben', WED, 'early'))).toEqual(nothing)
  })

  it('removes a saved shift by its id, and forgets an unsaved one', () => {
    const saved = find(start(), 's-ben', WED, 'late')

    expect(changesOf(removeShift(start(), saved.key)).delete).toEqual([saved.id])

    const added = addShift(start(), 's-ben', SAT, 'early')
    expect(changesOf(removeShift(added, find(added, 's-ben', SAT, 'early').key))).toEqual(nothing)
  })

  it('sends an adjusted shift with its reason', () => {
    const shift = find(start(), 's-ben', WED, 'early')
    const draft = setReason(adjustShift(start(), shift.key, '06:00', '14:00'), shift.key, 'Dock inspection')

    expect(changesOf(draft).update).toEqual([
      { id: shift.id, startsAt: reno(WED, '06:00'), endsAt: reno(WED, '14:00'), reason: 'Dock inspection' },
    ])
  })

  it('counts a shift adjusted and then reset as unchanged', () => {
    const shift = find(start(), 's-ben', WED, 'early')

    expect(changesOf(resetShift(adjustShift(start(), shift.key, '06:00', '14:00'), shift.key))).toEqual(nothing)
  })
})

describe('draftProblems', () => {
  const adjusted = (from: string, to: string) => {
    const shift = find(start(), 's-ben', WED, 'early')
    return { draft: adjustShift(start(), shift.key, from, to), key: shift.key }
  }

  it('given no changes, finds none', () => {
    expect(draftProblems(start())).toEqual({})
  })

  it('asks for a reason for an adjustment', () => {
    const { draft, key } = adjusted('06:00', '14:00')

    expect(draftProblems(draft)).toEqual({ [key]: 'Enter a reason.' })
    expect(draftProblems(setReason(draft, key, '  '))).toEqual({ [key]: 'Enter a reason.' })
    expect(draftProblems(setReason(draft, key, 'Dock'))).toEqual({})
  })

  it('past 12 hours, needs the override ticked', () => {
    const { draft, key } = adjusted('05:00', '17:30')
    const reasoned = setReason(draft, key, 'Truck')

    expect(draftProblems(reasoned)).toEqual({ [key]: 'Shifts over 12h need to be allowed.' })
    expect(draftProblems(setReason(reasoned, key, 'Truck', true))).toEqual({})
  })

  it('past 18 hours, stays blocked', () => {
    const { draft, key } = adjusted('05:00', '23:30')

    expect(draftProblems(setReason(draft, key, 'Truck', true))).toEqual({ [key]: 'A shift can’t be longer than 18h.' })
  })
})

describe('copyDays, for one employee', () => {
  it('replaces everything on the picked days with the shifts of the source day', () => {
    const draft = copyDays(start(), 's-ben', WED, [SAT, THU])

    expect(of(draft, 's-ben', SAT)).toEqual(['early 05:00–13:00', 'late 13:00–21:00'])
    expect(of(draft, 's-ben', THU)).toEqual(['early 05:00–13:00', 'late 13:00–21:00'])
  })

  it('leaves past days and days with time off alone', () => {
    // Friday is a Mid; Monday (past) and Sunday are Late, and Tuesday is vacation.
    const draft = copyDays(start(), 's-sofia', '2026-11-20', ['2026-11-16', TODAY, SUN])

    expect(of(draft, 's-sofia', '2026-11-16')).toEqual(['late 13:00–21:00'])
    expect(of(draft, 's-sofia', TODAY)).toEqual([])
    expect(of(draft, 's-sofia', SUN)).toEqual(['mid 09:00–17:00'])
  })

  it('keeps adjusted hours and points at the original for its reason', () => {
    const source = find(start(), 's-kenji', WED, 'mid')

    const draft = copyDays(start(), 's-kenji', WED, [SAT])

    expect(changesOf(draft).create).toEqual([
      { userId: 's-kenji', preset: 'mid', startsAt: reno(SAT, '07:00'), endsAt: reno(SAT, '12:00'), copiedFrom: source.id },
    ])
    expect(draftProblems(draft)).toEqual({})
  })
})

describe('copying a long shift', () => {
  it('carries the override already given to the original', () => {
    const shift = find(start(), 's-ben', WED, 'early')
    const long = setReason(adjustShift(start(), shift.key, '05:00', '19:00'), shift.key, 'Truck', true)
    const withoutLate = removeShift(long, find(long, 's-ben', WED, 'late').key)

    const draft = copyDays(withoutLate, 's-ben', WED, [SAT])

    expect(changesOf(draft).create).toEqual([expect.objectContaining({ allowLongShift: true, reason: 'Truck' })])
    expect(draftProblems(draft)).toEqual({})
  })
})

describe('copyShift, for the team', () => {
  it('copies each person in the block to the picked days', () => {
    const draft = copyShift(start(), WED, 'mid', [SUN])

    expect(of(draft, 's-jamal', SUN)).toEqual(['mid 09:00–17:00'])
    expect(of(draft, 's-kenji', SUN)).toEqual(['mid 07:00–12:00'])
  })

  it("gives someone the copy beside their other shift that day when the two don't share any hours", () => {
    const draft = copyShift(start(), WED, 'mid', [THU])

    // Kenji already works 13:00–21:00 on Thursday; the copied 07:00–12:00 is over before that starts.
    expect(of(draft, 's-kenji', THU)).toEqual(['late 13:00–21:00', 'mid 07:00–12:00'])
  })

  it('does not give someone the copy when they already work some of those hours that day', () => {
    // First put Kenji on an Early that Saturday.
    const withMid = addShift(start(), 's-kenji', SAT, 'early')

    const draft = copyShift(withMid, WED, 'mid', [SAT])

    // Kenji has Early 05:00–13:00 on Saturday, which covers the copy, so he gets nothing new.
    expect(of(draft, 's-kenji', SAT)).toEqual(['early 05:00–13:00'])
  })

  it('does not give someone a preset they already have that day, even at other hours', () => {
    const shift = find(start(), 's-jamal', THU, 'mid')
    const moved = adjustShift(start(), shift.key, '18:00', '20:00')

    const draft = copyShift(moved, WED, 'mid', [THU])

    expect(of(draft, 's-jamal', THU)).toEqual(['mid 18:00–20:00'])
  })

  it('skips past days', () => {
    const draft = copyShift(start(), WED, 'mid', ['2026-11-16'])

    // Kenji's 07:00–12:00 wouldn't overlap Monday's Late, so only the date stops it.
    expect(of(draft, 's-kenji', '2026-11-16')).toEqual(['late 13:00–21:00'])
  })

  it('skips people with time off', () => {
    expect(of(copyShift(start(), WED, 'early', [THU]), 's-alina', THU)).toEqual([]) // on leave
  })

  it('leaves the draft it was given unchanged', () => {
    const draft = start()
    copyShift(draft, WED, 'mid', [SUN])
    removeShift(draft, draft.shifts[0].key)

    expect(changesOf(draft)).toEqual(nothing)
  })
})
