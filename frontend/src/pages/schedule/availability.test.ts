import { describe, expect, it } from 'vitest'
import { renoShift } from '../../test/schedule-fixtures.ts'
import { dayHeadcount, statusOn, timeOffOn } from './availability.ts'

const RENO = 'America/Los_Angeles'
const off = (userId: string, type: 'vacation' | 'leave' | 'sick', startDate: string, endDate = startDate) => ({
  userId,
  type,
  startDate,
  endDate,
})

describe('timeOffOn', () => {
  const vacation = [off('u1', 'vacation', '2026-11-20', '2026-11-24')]

  it.each([
    ['the day before', '2026-11-19', null],
    ['the first day', '2026-11-20', 'vacation'],
    ['a day in the next week', '2026-11-23', 'vacation'],
    ['the last day', '2026-11-24', 'vacation'],
    ['the day after', '2026-11-25', null],
  ])('given %s, answers %s → %s', (_case, date, expected) => {
    expect(timeOffOn(vacation, 'u1', date)).toBe(expected)
  })

  it("ignores another person's time off", () => {
    expect(timeOffOn(vacation, 'u2', '2026-11-20')).toBeNull()
  })
})

describe('statusOn', () => {
  const member = { id: 'u1', currentStatus: 'lunch' as const }
  const today = '2026-11-17'

  it.each(['vacation', 'sick', 'leave'] as const)('given %s covering today, that replaces the stored status', (type) => {
    expect(statusOn(member, [off('u1', type, today)], today)).toBe(type)
  })

  it('given time off on other days only, keeps the stored status', () => {
    expect(statusOn(member, [off('u1', 'vacation', '2026-11-18', '2026-11-20')], today)).toBe('lunch')
  })
})

describe('dayHeadcount', () => {
  const TUE = '2026-11-17'
  const SAT = '2026-11-21'
  type Preset = 'early' | 'mid' | 'late'
  const shift = (userId: string, preset: Preset = 'early', date = TUE) => ({ userId, preset, ...renoShift(date, '05:00', '13:00') })
  /** One person per letter: e(arly), m(id) or l(ate). */
  const people = (letters: string, date = TUE) =>
    [...letters].map((letter, i) => shift(`u${i}`, letter === 'e' ? 'early' : letter === 'm' ? 'mid' : 'late', date))
  const none = { early: 0, mid: 0, late: 0 }

  it.each([
    ['a weekday with every slot filled', TUE, 'eeml', { count: 4, need: 4, open: none, openCount: 0, state: 'covered' }],
    ['a weekday with someone spare', TUE, 'eemll', { count: 5, need: 4, open: none, openCount: 0, state: 'over' }],
    ['enough people but the wrong shifts', TUE, 'eeee', { count: 4, need: 4, open: { early: 0, mid: 1, late: 1 }, openCount: 2, state: 'short' }],
    ['spare people and still an open slot', TUE, 'eeemm', { count: 5, need: 4, open: { early: 0, mid: 0, late: 1 }, openCount: 1, state: 'short' }],
    ['an empty weekday', TUE, '', { count: 0, need: 4, open: { early: 2, mid: 1, late: 1 }, openCount: 4, state: 'short' }],
    ['a Saturday needing no Mid', SAT, 'el', { count: 2, need: 2, open: none, openCount: 0, state: 'covered' }],
    ['an empty Sunday', '2026-11-22', '', { count: 0, need: 2, open: { early: 1, mid: 0, late: 1 }, openCount: 2, state: 'short' }],
  ])('reports %s', (_case, date, letters, expected) => {
    expect(dayHeadcount(date, people(letters, date), [], RENO)).toEqual(expected)
  })

  it('lets a double fill both slots while counting the person once', () => {
    const double = [shift('u1', 'early', SAT), shift('u1', 'late', SAT)]

    expect(dayHeadcount(SAT, double, [], RENO)).toMatchObject({ count: 1, need: 2, openCount: 0 })
  })

  it.each(['sick', 'vacation', 'leave'] as const)('reopens the slot of someone on %s that day', (type) => {
    const result = dayHeadcount(TUE, people('eeml'), [off('u2', type, TUE)], RENO)

    expect(result).toMatchObject({ count: 3, open: { early: 0, mid: 1, late: 0 }, state: 'short' })
  })

  it('counts a shift only on the day it starts in the warehouse, even when it runs past midnight', () => {
    const overnight = { userId: 'u1', preset: 'late' as const, startsAt: '2026-11-18T06:00:00.000Z', endsAt: '2026-11-18T09:00:00.000Z' }

    expect(dayHeadcount(TUE, [overnight], [], RENO).count).toBe(1)
    expect(dayHeadcount('2026-11-18', [overnight], [], RENO).count).toBe(0)
  })
})
