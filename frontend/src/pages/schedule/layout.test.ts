import { describe, expect, it } from 'vitest'
import { reno, renoShift } from '../../test/schedule-fixtures.ts'
import { dayBlocks, visibleHours } from './layout.ts'

const RENO = 'America/Los_Angeles'
const TUE = '2026-11-17'
const shift = (userId: string, from: string, to: string) => ({ userId, ...renoShift(TUE, from, to) })
const early = (userId: string) => shift(userId, '05:00', '13:00')
const mid = (userId: string) => shift(userId, '09:00', '17:00')
const late = (userId: string) => shift(userId, '13:00', '21:00')

const byLabel = (blocks: ReturnType<typeof dayBlocks>) =>
  Object.fromEntries(blocks.map((b) => [b.label, { lane: b.lane, lanes: b.lanes }]))

describe('dayBlocks', () => {
  it('puts people with identical hours in one block, listing each once', () => {
    const blocks = dayBlocks([early('u1'), early('u2'), early('u1')], RENO)

    expect(blocks).toHaveLength(1)
    expect(blocks[0].userIds).toEqual(['u1', 'u2'])
  })

  it.each([
    ['05:00', '13:00', 'Early'],
    ['09:00', '17:00', 'Mid'],
    ['13:00', '21:00', 'Late'],
    ['05:00', '13:30', '05:00–13:30'],
    ['07:00', '12:00', '07:00–12:00'],
  ])('labels %s to %s as "%s"', (from, to, label) => {
    expect(dayBlocks([shift('u1', from, to)], RENO)[0].label).toBe(label)
  })

  it("reads the hours in the warehouse's zone", () => {
    const [block] = dayBlocks([early('u1')], 'America/Denver')

    expect(block.label).toBe('06:00–14:00')
  })

  it('orders blocks by when they start', () => {
    expect(dayBlocks([late('u1'), early('u2'), mid('u3')], RENO).map((b) => b.label)).toEqual(['Early', 'Mid', 'Late'])
  })

  it('gives a block with nothing overlapping it the full width', () => {
    expect(byLabel(dayBlocks([early('u1')], RENO))).toEqual({ Early: { lane: 0, lanes: 1 } })
  })

  it('as in the mockup, puts Mid beside Early and Late, which share a lane', () => {
    expect(byLabel(dayBlocks([early('u1'), mid('u2'), late('u3')], RENO))).toEqual({
      Early: { lane: 0, lanes: 2 },
      Mid: { lane: 1, lanes: 2 },
      Late: { lane: 0, lanes: 2 },
    })
  })

  it('gives three blocks that all overlap a lane each', () => {
    const blocks = dayBlocks([early('u1'), mid('u2'), shift('u3', '10:00', '12:00')], RENO)

    expect(blocks.map((b) => b.lane).sort()).toEqual([0, 1, 2])
    expect(blocks.every((b) => b.lanes === 3)).toBe(true)
  })

  it('widens only the blocks that overlap each other', () => {
    const blocks = dayBlocks([shift('u1', '05:00', '09:00'), shift('u2', '06:00', '08:00'), shift('u3', '10:00', '14:00')], RENO)

    expect(byLabel(blocks)['10:00–14:00']).toEqual({ lane: 0, lanes: 1 })
  })

  it('measures each block in minutes from midnight', () => {
    expect(dayBlocks([early('u1')], RENO)[0]).toMatchObject({ startMinutes: 300, endMinutes: 780, endsNextDay: false })
  })

  it('cuts a shift that runs past midnight off at the end of the day and flags it', () => {
    const overnight = { userId: 'u1', startsAt: reno(TUE, '18:00'), endsAt: reno('2026-11-18', '02:00') }

    expect(dayBlocks([overnight], RENO)[0]).toMatchObject({
      label: '18:00–02:00',
      startMinutes: 1080,
      endMinutes: 1440,
      endsNextDay: true,
    })
  })

  it('does not flag a shift that ends exactly at midnight', () => {
    const untilMidnight = { userId: 'u1', startsAt: reno(TUE, '16:00'), endsAt: reno('2026-11-18', '00:00') }

    expect(dayBlocks([untilMidnight], RENO)[0]).toMatchObject({ endMinutes: 1440, endsNextDay: false })
  })
})

describe('visibleHours', () => {
  const blocksOf = (...shifts: ReturnType<typeof shift>[]) => dayBlocks(shifts, RENO)

  it.each([
    ['no shifts', [], { from: 5, to: 22 }],
    ['shifts within the usual day', [mid('u1')], { from: 5, to: 22 }],
    ['an early start', [shift('u1', '03:30', '09:00')], { from: 3, to: 22 }],
    ['a late finish', [shift('u1', '15:00', '23:15')], { from: 5, to: 24 }],
  ])('given %s, shows %o', (_case, shifts, expected) => {
    expect(visibleHours(blocksOf(...shifts))).toEqual(expected)
  })
})
