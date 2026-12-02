import { describe, expect, it } from 'vitest'
import { reno, renoShift } from '../../test/schedule-fixtures.ts'
import { overtimeDates, overtimeHours, scheduledHours, timeOffHours } from './hours.ts'

const TUE = '2026-11-17'
const early = renoShift(TUE, '05:00', '13:00')
const mid = renoShift(TUE, '09:00', '17:00')
const late = renoShift(TUE, '13:00', '21:00')

describe('scheduledHours', () => {
  it.each([
    ['no shifts', [], 0],
    ['one Early shift', [early], 8],
    ['overlapping Early and Mid, counting the overlap once', [early, mid], 12],
    ['back-to-back Early and Late', [early, late], 16],
    ['two identical shifts', [early, early], 8],
    ['a shift inside another', [renoShift(TUE, '05:00', '17:30'), renoShift(TUE, '07:00', '09:00')], 12.5],
    ['a 5h custom shift', [renoShift(TUE, '07:00', '12:00')], 5],
    ['a quarter-hour finish', [renoShift(TUE, '07:00', '13:15')], 6.25],
    ['a long shift, with nothing taken off for lunch', [renoShift(TUE, '05:00', '17:00')], 12],
    ['two separate 7h periods, not counting the gap', [renoShift(TUE, '00:00', '07:00'), renoShift(TUE, '09:00', '16:00')], 14],
  ])('given %s, totals %o', (_case, shifts, expected) => {
    expect(scheduledHours(shifts as ReturnType<typeof renoShift>[])).toBe(expected)
  })

  it('gives the same total whatever order the shifts come in', () => {
    expect(scheduledHours([late, mid, early])).toBe(scheduledHours([early, mid, late]))
  })

  it('counts the extra hour of the night the clocks go back', () => {
    // 22:00 PDT to 06:00 PST is nine hours, although the clocks only move eight.
    const overnight = { startsAt: '2026-11-01T05:00:00.000Z', endsAt: '2026-11-01T14:00:00.000Z' }

    expect(scheduledHours([overnight])).toBe(9)
  })

  it('merges a shift that runs past midnight with one that starts before it ends', () => {
    const overnight = { startsAt: reno(TUE, '20:00'), endsAt: reno('2026-11-18', '02:00') }
    const next = renoShift('2026-11-18', '01:00', '05:00')

    expect(scheduledHours([overnight, next])).toBe(9)
  })
})

describe('overtimeHours', () => {
  it.each([
    [0, 0],
    [39.5, 0],
    [40, 0],
    [40.25, 0.25],
    [48.5, 8.5],
  ])('given %o hours, is %o', (hours, overtime) => {
    expect(overtimeHours(hours)).toBe(overtime)
  })
})

describe('overtimeDates', () => {
  const week = ['16', '17', '18', '19', '20', '21'].map((day) => renoShift(`2026-11-${day}`, '05:00', '13:00'))

  it('marks only the days after the week reaches 40 hours, not the day that reaches it exactly', () => {
    expect(overtimeDates(week, 'America/Los_Angeles')).toEqual(['2026-11-21'])
  })

  it('marks the day that takes the week past 40 hours, even before a sixth shift', () => {
    const withDouble = [...week.slice(0, 5), renoShift('2026-11-20', '13:00', '21:00')]

    expect(overtimeDates(withDouble, 'America/Los_Angeles')).toEqual(['2026-11-20'])
  })

  it('given exactly 40 hours, marks nothing', () => {
    expect(overtimeDates(week.slice(0, 5), 'America/Los_Angeles')).toEqual([])
  })
})

describe('timeOffHours', () => {
  const off = (type: 'vacation' | 'leave' | 'sick', startDate: string, endDate: string, userId = 'u1') => ({
    userId,
    type,
    startDate,
    endDate,
  })
  const weekStart = '2026-11-16'

  it('counts 8 hours for each weekday off, by type', () => {
    const timeOff = [off('vacation', '2026-11-16', '2026-11-18'), off('leave', '2026-11-19', '2026-11-19')]

    expect(timeOffHours(timeOff, 'u1', weekStart)).toEqual({ vacation: 24, leave: 8 })
  })

  it('counts nothing for the weekend', () => {
    expect(timeOffHours([off('vacation', '2026-11-20', '2026-11-22')], 'u1', weekStart)).toEqual({ vacation: 8, leave: 0 })
  })

  it('counts only the days inside the week shown', () => {
    expect(timeOffHours([off('vacation', '2026-11-12', '2026-11-17')], 'u1', weekStart)).toEqual({ vacation: 16, leave: 0 })
    expect(timeOffHours([off('leave', '2026-11-20', '2026-11-25')], 'u1', weekStart)).toEqual({ vacation: 0, leave: 8 })
  })

  it("ignores sick days, whose shifts are counted as hours, and other people's time off", () => {
    const timeOff = [off('sick', '2026-11-17', '2026-11-17'), off('vacation', '2026-11-18', '2026-11-18', 'u2')]

    expect(timeOffHours(timeOff, 'u1', weekStart)).toEqual({ vacation: 0, leave: 0 })
  })
})
