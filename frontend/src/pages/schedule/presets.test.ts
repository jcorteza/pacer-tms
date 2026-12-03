import { describe, expect, it } from 'vitest'
import { renoShift } from '../../test/schedule-fixtures.ts'
import { isAdjusted, weekNeeds } from './presets.ts'

const RENO = 'America/Los_Angeles'
const TUE = '2026-11-17'
const shift = (preset: 'early' | 'mid' | 'late', from: string, to: string) => ({ preset, ...renoShift(TUE, from, to) })

describe('isAdjusted', () => {
  it.each([
    ['early', '05:00', '13:00'],
    ['mid', '09:00', '17:00'],
    ['late', '13:00', '21:00'],
  ] as const)('given a %s shift at its preset hours, is false', (preset, from, to) => {
    expect(isAdjusted(shift(preset, from, to), RENO)).toBe(false)
  })

  it.each([
    ['a different start', '06:00', '13:00'],
    ['a different end', '05:00', '13:30'],
    ["another preset's hours", '09:00', '17:00'],
  ])('given %s, is true', (_case, from, to) => {
    expect(isAdjusted(shift('early', from, to), RENO)).toBe(true)
  })

  it('compares clock times at the warehouse', () => {
    expect(isAdjusted(shift('early', '05:00', '13:00'), 'America/Denver')).toBe(true)
  })
})

describe('weekNeeds', () => {
  it('totals the people needed per preset across a week', () => {
    expect(weekNeeds('2026-11-23')).toEqual({ early: 12, mid: 5, late: 7, total: 24 })
  })
})
