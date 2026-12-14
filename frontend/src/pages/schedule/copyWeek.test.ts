import { describe, expect, it } from 'vitest'
import { emptyWeek, reno, renoShift, renoWarehouse, renoWeek, staff, WEEK } from '../../test/schedule-fixtures.ts'
import { acceptAll, copyLastWeek, decide } from './copyWeek.ts'
import { changesOf, type Draft, draftProblems, newDraft } from './draft.ts'

/** "Today" is Tue 17 Nov 2026, and the week of the 23rd is the one copied into. */
const TODAY = '2026-11-17'
const MON = '2026-11-23'
const TUE = '2026-11-24'
const WED = '2026-11-25'
const SUN = '2026-11-29'
const everyone = staff.map((person) => person.id)

type Week = ReturnType<typeof emptyWeek>
/** The week of the 23rd, with this week loaded as the one to copy from. */
const nextWeek = (over: Partial<Week> = {}) => newDraft({ ...emptyWeek(renoWarehouse, MON), ...over }, TODAY, [renoWeek])
const shiftOn = (id: number, userId: string, date: string, preset: 'early' | 'mid' | 'late', from: string, to: string) => ({
  id,
  userId,
  preset,
  ...renoShift(date, from, to),
})
const lateOn = (userId: string, date: string, id = 900) => shiftOn(id, userId, date, 'late', '13:00', '21:00')

const of = (draft: Draft, userId: string, date: string) =>
  draft.shifts
    .filter((s) => s.userId === userId && s.date === date)
    .map((s) => `${s.preset} ${s.from}–${s.to}`)
    .sort()
const overwrites = (draft: Draft) => draft.copy!.overwrites.map((o) => `${o.userId} ${o.date}`).sort()

describe('copying into an empty week', () => {
  it('puts each of last week’s shifts on the same weekday, adjusted hours included, with nothing to review', () => {
    const draft = copyLastWeek(nextWeek(), everyone)

    expect(changesOf(draft).create).toHaveLength(renoWeek.shifts.length)
    expect(of(draft, 's-ben', WED)).toEqual(['early 05:00–13:00', 'late 13:00–21:00'])
    expect(of(draft, 's-kenji', WED)).toEqual(['mid 07:00–12:00'])
    expect(overwrites(draft)).toEqual([])
    expect(draftProblems(draft)).toEqual({})
  })

  it('records the id of each original, so its logged reason carries over', () => {
    const original = renoWeek.shifts.find((s) => s.userId === 's-kenji' && s.preset === 'mid' && s.startsAt === reno('2026-11-18', '07:00'))!

    const created = changesOf(copyLastWeek(nextWeek(), ['s-kenji'])).create

    expect(created).toContainEqual(expect.objectContaining({ startsAt: reno(WED, '07:00'), copiedFrom: original.id }))
  })

  it('copies only the people asked for', () => {
    const created = changesOf(copyLastWeek(nextWeek(), ['s-ben'])).create

    expect(new Set(created.map((shift) => shift.userId))).toEqual(new Set(['s-ben']))
  })
})

describe('days already scheduled', () => {
  it('leaves a day that already matches last week, with nothing to review', () => {
    const matching = shiftOn(900, 's-ben', TUE, 'early', '05:00', '13:00')

    const draft = copyLastWeek(nextWeek({ shifts: [matching] }), ['s-ben'])

    expect(overwrites(draft)).toEqual([])
    expect(changesOf(draft).delete).toEqual([])
    expect(changesOf(draft).create).toHaveLength(renoWeek.shifts.filter((s) => s.userId === 's-ben').length - 1)
  })

  it.each([
    ['a different shift', lateOn('s-ben', TUE), ['early 05:00–13:00']],
    ['the same preset at other hours', shiftOn(900, 's-ben', TUE, 'early', '06:00', '14:00'), ['early 05:00–13:00']],
  ])('lists a day with %s, showing the copy until it is decided', (_case, current, copied) => {
    const draft = copyLastWeek(nextWeek({ shifts: [current] }), ['s-ben'])

    expect(overwrites(draft)).toEqual([`s-ben ${TUE}`])
    expect(of(draft, 's-ben', TUE)).toEqual(copied)
  })

  it('lists a day not worked last week, keeping the current shift on show until it is decided', () => {
    const draft = copyLastWeek(nextWeek({ shifts: [lateOn('s-alina', SUN)] }), everyone)

    expect(overwrites(draft)).toEqual([`s-alina ${SUN}`])
    expect(of(draft, 's-alina', SUN)).toEqual(['late 13:00–21:00'])
  })
})

describe('deciding on an overwrite', () => {
  const draft = () => copyLastWeek(nextWeek({ shifts: [lateOn('s-ben', TUE, 900), lateOn('s-alina', SUN, 901)] }), everyone)
  const ben = `s-ben ${TUE}`
  const alina = `s-alina ${SUN}`

  it('accepting replaces what was there', () => {
    const next = decide(draft(), ben, 'accept')

    expect(of(next, 's-ben', TUE)).toEqual(['early 05:00–13:00'])
    expect(changesOf(next).delete).toContain(900)
  })

  it('accepting a day not worked last week removes its shift', () => {
    const next = decide(draft(), alina, 'accept')

    expect(of(next, 's-alina', SUN)).toEqual([])
    expect(changesOf(next).delete).toContain(901)
  })

  it('keeping the current shift leaves the day unchanged', () => {
    const next = decide(draft(), ben, 'keep')

    expect(of(next, 's-ben', TUE)).toEqual(['late 13:00–21:00'])
    expect(changesOf(next).delete).not.toContain(900)
    // Alina also starts at 05:00 that day, so only Ben's copies are looked at.
    expect(changesOf(next).create.filter((s) => s.userId === 's-ben').map((s) => s.startsAt)).not.toContain(reno(TUE, '05:00'))
  })

  it('can be undone, putting it back to review', () => {
    const next = decide(decide(draft(), ben, 'keep'), ben, null)

    expect(next.copy!.overwrites.find((o) => o.key === ben)!.decision).toBeNull()
    expect(of(next, 's-ben', TUE)).toEqual(['early 05:00–13:00'])
  })

  it('accepting all decides the ones still open, leaving earlier choices', () => {
    const next = acceptAll(decide(draft(), ben, 'keep'))

    expect(next.copy!.overwrites.map((o) => [o.key, o.decision]).sort()).toEqual([
      [alina, 'accept'],
      [ben, 'keep'],
    ])
  })
})

describe('days that are not touched', () => {
  it('skips and reports a day with time off on which last week had a shift', () => {
    const timeOff = [{ userId: 's-ben', type: 'vacation' as const, startDate: MON, endDate: MON }]

    const draft = copyLastWeek(nextWeek({ timeOff }), everyone)

    expect(of(draft, 's-ben', MON)).toEqual([])
    expect(draft.copy!.timeOffSkipped).toEqual([{ userId: 's-ben', date: MON }])
    expect(of(draft, 's-ben', TUE)).toEqual(['early 05:00–13:00'])
  })

  it('does not report time off on a day there was nothing to copy', () => {
    const timeOff = [{ userId: 's-ben', type: 'vacation' as const, startDate: SUN, endDate: SUN }]

    expect(copyLastWeek(nextWeek({ timeOff }), everyone).copy!.timeOffSkipped).toEqual([])
  })

  it('leaves past days of this week alone', () => {
    const lastWeek = {
      ...emptyWeek(renoWarehouse, '2026-11-09'),
      shifts: [shiftOn(901, 's-ben', '2026-11-09', 'early', '05:00', '13:00'), shiftOn(902, 's-ben', '2026-11-11', 'early', '05:00', '13:00')],
    }

    const draft = copyLastWeek(newDraft(emptyWeek(), TODAY, [lastWeek]), everyone)

    expect(changesOf(draft).create).toEqual([expect.objectContaining({ startsAt: reno('2026-11-18', '05:00') })])
  })

  it('given nothing last week, proposes no copies and no removals', () => {
    const draft = copyLastWeek(newDraft({ ...emptyWeek(renoWarehouse, MON), shifts: [lateOn('s-ben', TUE)] }, TODAY, [emptyWeek()]), everyone)

    expect(overwrites(draft)).toEqual([])
    expect(changesOf(draft)).toEqual({ create: [], update: [], delete: [] })
  })
})

describe('the days a copy covers', () => {
  it('is the whole week for a week still ahead', () => {
    expect(copyLastWeek(nextWeek(), everyone).copy).toMatchObject({
      from: { first: WEEK, last: '2026-11-22' },
      to: { first: MON, last: SUN },
    })
  })

  it('partway through a week, runs from today', () => {
    expect(copyLastWeek(newDraft(emptyWeek(), TODAY, [emptyWeek(renoWarehouse, '2026-11-09')]), everyone).copy).toMatchObject({
      from: { first: '2026-11-10', last: '2026-11-15' },
      to: { first: TODAY, last: '2026-11-22' },
    })
  })
})

describe('other rules', () => {
  it('keeps the clock time across the end of daylight saving', () => {
    const before = {
      ...emptyWeek(renoWarehouse, '2026-10-26'),
      // 05:00 in Reno while on daylight time (UTC−7)
      shifts: [{ id: 903, userId: 's-ben', preset: 'early' as const, startsAt: '2026-10-26T12:00:00.000Z', endsAt: '2026-10-26T20:00:00.000Z' }],
    }

    const draft = copyLastWeek(newDraft(emptyWeek(renoWarehouse, '2026-11-02'), '2026-10-30', [before]), everyone)

    expect(changesOf(draft).create[0].startsAt).toBe('2026-11-02T13:00:00.000Z') // 05:00 on standard time
  })

  it('keeps the override of a long shift', () => {
    const long = shiftOn(904, 's-ben', WEEK, 'early', '05:00', '19:00')
    const draft = newDraft(emptyWeek(renoWarehouse, MON), TODAY, [{ ...emptyWeek(), shifts: [long] }])

    expect(changesOf(copyLastWeek(draft, everyone)).create).toEqual([expect.objectContaining({ allowLongShift: true, copiedFrom: 904 })])
  })
})
