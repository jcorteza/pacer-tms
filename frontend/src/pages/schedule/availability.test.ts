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
  const shift = (userId: string, date = TUE, from = '05:00', to = '13:00') => ({ userId, ...renoShift(date, from, to) })
  const people = (count: number, date = TUE) => Array.from({ length: count }, (_, i) => shift(`u${i}`, date))

  it.each([
    ['short on a weekday', TUE, 3, { count: 3, need: 4, state: 'short', difference: 1 }],
    ['exactly covered on a weekday', TUE, 4, { count: 4, need: 4, state: 'covered', difference: 0 }],
    ['over on a weekday', TUE, 5, { count: 5, need: 4, state: 'over', difference: 1 }],
    ['covered on a Saturday with two', SAT, 2, { count: 2, need: 2, state: 'covered', difference: 0 }],
    ['short on a Sunday with one', '2026-11-22', 1, { count: 1, need: 2, state: 'short', difference: 1 }],
    ['empty on a Friday', '2026-11-20', 0, { count: 0, need: 4, state: 'short', difference: 4 }],
  ])('reports a day that is %s', (_case, date, count, expected) => {
    expect(dayHeadcount(date, people(count, date), [], RENO)).toEqual(expected)
  })

  it('counts a person once, however many shifts they have that day', () => {
    const double = [shift('u1'), shift('u1', TUE, '13:00', '21:00')]

    expect(dayHeadcount(TUE, double, [], RENO).count).toBe(1)
  })

  it.each(['sick', 'vacation', 'leave'] as const)('leaves out someone who is on %s that day', (type) => {
    expect(dayHeadcount(TUE, people(2), [off('u0', type, TUE)], RENO).count).toBe(1)
  })

  it('counts a shift only on the day it starts in the warehouse, even when it runs past midnight', () => {
    const overnight = { userId: 'u1', startsAt: '2026-11-18T06:00:00.000Z', endsAt: '2026-11-18T09:00:00.000Z' } // Tue 22:00 to Wed 01:00

    expect(dayHeadcount(TUE, [overnight], [], RENO).count).toBe(1)
    expect(dayHeadcount('2026-11-18', [overnight], [], RENO).count).toBe(0)
  })
})
