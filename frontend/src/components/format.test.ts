import { describe, expect, it } from 'vitest'
import { contentsLabel, dateLabel, dueLabel, dateTimeLabel, fromInputValue, toInputValue, unitsLabel } from './format.ts'

const TOKYO = 'Asia/Tokyo'
const NEW_YORK = 'America/New_York'
// 14:30 on 19 Nov in Portland, which is already the 20th in Tokyo.
const MOMENT = '2026-11-19T22:30:00.000Z'

describe('showing a moment in the viewer’s time zone', () => {
  it.each([
    [NEW_YORK, '19 Nov 2026, 5:30 PM EST'],
    [TOKYO, '20 Nov 2026, 7:30 AM GMT+9'],
  ])('given a viewer in %s, shows the date and time on their clock', (zone, expected) => {
    expect(dateTimeLabel(MOMENT, zone)).toBe(expected)
  })

  it('shows only the viewer’s date for a date label, which also depends on the zone', () => {
    expect(dateLabel(MOMENT, NEW_YORK)).toBe('19 Nov 2026')
    expect(dateLabel(MOMENT, TOKYO)).toBe('20 Nov 2026')
  })
})

describe('moving between a moment and a date-time input', () => {
  it.each([
    [NEW_YORK, '2026-11-19T17:30'],
    [TOKYO, '2026-11-20T07:30'],
  ])('given a viewer in %s, fills the input with their own clock reading', (zone, expected) => {
    expect(toInputValue(MOMENT, zone)).toBe(expected)
  })

  it.each([NEW_YORK, TOKYO])('given a viewer in %s, reads the input back as the same moment', (zone) => {
    expect(fromInputValue(toInputValue(MOMENT, zone), zone)).toBe(MOMENT)
  })

  it('reads a time the clocks skip over as the moment just after, rather than failing', () => {
    expect(fromInputValue('2026-03-08T02:30', NEW_YORK)).toBe('2026-03-08T07:30:00.000Z')
  })

  it('reads a time the clocks repeat as its first occurrence', () => {
    expect(fromInputValue('2026-11-01T01:30', NEW_YORK)).toBe('2026-11-01T05:30:00.000Z')
  })
})

describe('wording a count of packed units', () => {
  it.each([
    [1, 'pallet', '1 pallet'],
    [3, 'pallet', '3 pallets'],
    [1, 'crate', '1 crate'],
    [2, 'crate', '2 crates'],
    [1, 'box', '1 box'],
    [10, 'box', '10 boxes'],
  ])('puts %i of the container %s as "%s"', (count, container, expected) => {
    expect(unitsLabel(count, container)).toBe(expected)
  })

  it('leaves the container out for goods that ship alone', () => {
    expect(unitsLabel(10, 'alone')).toBe('10')
    expect(unitsLabel(1, 'alone')).toBe('1')
  })
})

describe('wording what a shipment carries', () => {
  it.each([
    [3, 'pallet', 'Insulated bottles', '3 pallets of Insulated bottles'],
    [1, 'crate', 'Stoneware mugs', '1 crate of Stoneware mugs'],
    [10, 'box', 'Salsa', '10 boxes of Salsa'],
    [24, 'alone', 'Oak side table', '24 Oak side table'],
  ])('puts %i of %s with %s as "%s"', (count, container, name, expected) => {
    expect(contentsLabel(count, container, name)).toBe(expected)
  })
})

describe('saying how far off a deadline is', () => {
  const NOW = new Date('2026-11-17T12:00:00.000Z')

  it.each([
    ['2026-12-15T12:00:00.000Z', 'in 28 days'],
    ['2026-11-18T12:00:00.000Z', 'in 1 day'],
    ['2026-11-17T20:00:00.000Z', 'due today'],
    ['2026-11-17T12:00:00.000Z', 'due today'],
    ['2026-11-17T11:00:00.000Z', 'Overdue by less than a day'],
    ['2026-11-16T12:00:00.000Z', 'Overdue by 1 day'],
    ['2026-11-10T12:00:00.000Z', 'Overdue by 7 days'],
  ])('puts a deadline of %s as "%s"', (deadline, expected) => {
    expect(dueLabel(deadline, NOW)).toBe(expected)
  })
})
