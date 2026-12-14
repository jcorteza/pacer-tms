import { describe, expect, it } from 'vitest'
import { addDays, localDateOf, localTimeOf, todayIn, rangeLabel, weekDates, weekLabel, weekStartOf } from './dates.ts'

const RENO = 'America/Los_Angeles'
const SALT_LAKE = 'America/Denver'

/** These run with the process in Asia/Tokyo, so code that leans on the machine's zone gets the wrong day. */
describe('schedule dates', () => {
  it('runs outside the warehouse time zones', () => {
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('Asia/Tokyo')
  })

  it.each([
    ['a Monday', '2026-11-16', '2026-11-16'],
    ['a Wednesday', '2026-11-18', '2026-11-16'],
    ['a Sunday', '2026-11-22', '2026-11-16'],
    ['a day whose week starts in the previous month', '2026-12-01', '2026-11-30'],
    ['a day whose week starts in the previous year', '2027-01-01', '2026-12-28'],
  ])('given %s, finds the Monday that starts its week', (_case, date, monday) => {
    expect(weekStartOf(date)).toBe(monday)
  })

  it('lists the seven dates of a week, including the week the clocks go back', () => {
    expect(weekDates('2026-10-26')).toEqual([
      '2026-10-26',
      '2026-10-27',
      '2026-10-28',
      '2026-10-29',
      '2026-10-30',
      '2026-10-31',
      '2026-11-01',
    ])
  })

  it('adds and subtracts days across a month end', () => {
    expect(addDays('2026-11-30', 7)).toBe('2026-12-07')
    expect(addDays('2026-12-01', -7)).toBe('2026-11-24')
  })

  it.each([
    [RENO, '2026-11-22T22:59:00-08:00', '2026-11-22', '22:59'],
    [RENO, '2026-11-23T07:00:00.000Z', '2026-11-22', '23:00'],
    [SALT_LAKE, '2026-11-23T07:00:00.000Z', '2026-11-23', '00:00'],
    [RENO, '2026-11-02T07:30:00.000Z', '2026-11-01', '23:30'],
    [RENO, '2026-10-26T07:00:00.000Z', '2026-10-26', '00:00'],
  ])('in %s, reads %s as %s at %s', (zone, instant, date, time) => {
    expect(localDateOf(instant, zone)).toBe(date)
    expect(localTimeOf(instant, zone)).toBe(time)
  })

  it("gives today's date where the warehouse is, not where the browser is", () => {
    const now = new Date('2026-11-18T06:30:00.000Z') // already the 18th in Tokyo and in UTC

    expect(todayIn(RENO, now)).toBe('2026-11-17')
  })

  it.each([
    ['2026-11-16', '16–22 Nov 2026'],
    ['2026-10-26', '26 Oct – 1 Nov 2026'],
    ['2026-12-28', '28 Dec 2026 – 3 Jan 2027'],
  ])('labels the week of %s as "%s"', (weekStart, label) => {
    expect(weekLabel(weekStart)).toBe(label)
  })

  it.each([
    ['2026-11-17', '2026-11-22', '17–22 Nov 2026'],
    ['2026-12-01', '2026-12-06', '1–6 Dec 2026'],
    ['2026-11-28', '2026-12-06', '28 Nov – 6 Dec 2026'],
    ['2026-12-31', '2027-01-03', '31 Dec 2026 – 3 Jan 2027'],
    ['2026-11-22', '2026-11-22', '22 Nov 2026'],
  ])('labels %s to %s as "%s"', (first, last, label) => {
    expect(rangeLabel(first, last)).toBe(label)
  })
})
