import { describe, expect, it } from 'vitest'
import { reno, renoShift } from '../../test/schedule-fixtures.ts'
import { presetBlocks, shiftBlocks, visibleHours } from './layout.ts'

const RENO = 'America/Los_Angeles'
const TUE = '2026-11-17'
type Preset = 'early' | 'mid' | 'late'
const shift = (userId: string, preset: Preset, from: string, to: string) => ({ userId, preset, ...renoShift(TUE, from, to) })
const early = (userId: string) => shift(userId, 'early', '05:00', '13:00')
const mid = (userId: string) => shift(userId, 'mid', '09:00', '17:00')
const late = (userId: string) => shift(userId, 'late', '13:00', '21:00')
const overnight = {
  userId: 'u1',
  preset: 'late' as const,
  startsAt: reno(TUE, '18:00'),
  endsAt: reno('2026-11-18', '02:00'),
}
const nobodyNeeded = { early: 0, mid: 0, late: 0 }

const lanes = (blocks: { label: string; lane: number; lanes: number }[]) =>
  Object.fromEntries(blocks.map((b) => [b.label, { lane: b.lane, lanes: b.lanes }]))

describe('presetBlocks, for the team view', () => {
  it('puts everyone on a preset in one block, listing each once', () => {
    const blocks = presetBlocks([early('u1'), early('u2'), early('u1')], RENO, nobodyNeeded)

    expect(blocks).toHaveLength(1)
    expect(blocks[0]).toMatchObject({ preset: 'early', label: 'Early', userIds: ['u1', 'u2'], adjustedIds: [] })
  })

  it('keeps an adjusted shift in its preset block, at the preset hours, and says whose it is', () => {
    const [block, ...others] = presetBlocks([mid('u1'), shift('u2', 'mid', '07:00', '12:00')], RENO, nobodyNeeded)

    expect(others).toEqual([])
    expect(block).toMatchObject({ userIds: ['u1', 'u2'], adjustedIds: ['u2'], start: '09:00', end: '17:00' })
  })

  it('carries the open slots, adding a block for a preset nobody is on', () => {
    const blocks = presetBlocks([early('u1')], RENO, { early: 1, mid: 0, late: 2 })

    expect(blocks.map((b) => [b.label, b.userIds.length, b.open])).toEqual([
      ['Early', 1, 1],
      ['Late', 0, 2],
    ])
  })

  it('as in the mockup, puts Mid beside Early and Late, which share a lane', () => {
    expect(lanes(presetBlocks([early('u1'), mid('u2'), late('u3')], RENO, nobodyNeeded))).toEqual({
      Early: { lane: 0, lanes: 2 },
      Mid: { lane: 1, lanes: 2 },
      Late: { lane: 0, lanes: 2 },
    })
  })

  it('gives back-to-back blocks the full width', () => {
    expect(lanes(presetBlocks([early('u1'), late('u2')], RENO, nobodyNeeded))).toEqual({
      Early: { lane: 0, lanes: 1 },
      Late: { lane: 0, lanes: 1 },
    })
  })
})

describe('shiftBlocks, for one person', () => {
  it('shows a shift at its preset hours under the preset name', () => {
    expect(shiftBlocks([early('u1')], RENO)[0]).toMatchObject({
      label: 'Early',
      adjusted: false,
      start: '05:00',
      end: '13:00',
      startMinutes: 300,
      endMinutes: 780,
      endsNextDay: false,
    })
  })

  it('shows an adjusted shift at its real hours, marked', () => {
    expect(shiftBlocks([shift('u1', 'mid', '07:00', '12:00')], RENO)[0]).toMatchObject({
      label: 'Mid, adjusted',
      adjusted: true,
      start: '07:00',
      end: '12:00',
      startMinutes: 420,
    })
  })

  it("reads the hours in the warehouse's zone", () => {
    expect(shiftBlocks([early('u1')], 'America/Denver')[0]).toMatchObject({ start: '06:00', end: '14:00', adjusted: true })
  })

  it('orders by start and gives overlapping shifts a lane each', () => {
    const blocks = shiftBlocks([late('u1'), early('u1'), mid('u1')], RENO)

    expect(blocks.map((b) => b.label)).toEqual(['Early', 'Mid', 'Late'])
    expect(blocks.map((b) => b.lane)).toEqual([0, 1, 0])
  })

  it('cuts a shift that runs past midnight off at the end of the day and flags it', () => {
    expect(shiftBlocks([overnight], RENO)[0]).toMatchObject({ startMinutes: 1080, endMinutes: 1440, endsNextDay: true })
  })

  it('does not flag a shift that ends exactly at midnight', () => {
    const untilMidnight = { ...overnight, endsAt: reno('2026-11-18', '00:00') }

    expect(shiftBlocks([untilMidnight], RENO)[0]).toMatchObject({ endMinutes: 1440, endsNextDay: false })
  })
})

describe('visibleHours', () => {
  it.each([
    ['no shifts', [], { from: 5, to: 22 }],
    ['shifts within the usual day', [mid('u1')], { from: 5, to: 22 }],
    ['an early start', [shift('u1', 'early', '03:30', '09:00')], { from: 3, to: 22 }],
    ['a late finish', [shift('u1', 'late', '15:00', '23:15')], { from: 5, to: 24 }],
  ])('given %s, shows %o', (_case, shifts, expected) => {
    expect(visibleHours(shiftBlocks(shifts as ReturnType<typeof shift>[], RENO))).toEqual(expected)
  })
})
