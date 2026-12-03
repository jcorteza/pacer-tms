/** Where shifts sit in a day column of the calendar. */
import type { Shift } from '../../api/types.ts'
import { localDateOf, localTimeOf } from './dates.ts'
import { presetFor } from './presets.ts'

const DAY_MINUTES = 24 * 60
const USUAL_HOURS = { from: 5, to: 22 }

export type Block = {
  /** The preset's name, or the hours. */
  label: string
  preset?: string
  startsAt: string
  endsAt: string
  /** The same two instants as clock times at the warehouse. */
  start: string
  end: string
  startMinutes: number
  endMinutes: number
  endsNextDay: boolean
  userIds: string[]
  /** Which column the block takes among those overlapping it, and how many there are. */
  lane: number
  lanes: number
}

type DayShift = Pick<Shift, 'userId' | 'startsAt' | 'endsAt'>

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))

function toBlock(shift: DayShift, timeZone: string): Block {
  const start = localTimeOf(shift.startsAt, timeZone)
  const end = localTimeOf(shift.endsAt, timeZone)
  const crossesDate = localDateOf(shift.endsAt, timeZone) !== localDateOf(shift.startsAt, timeZone)
  // Ending exactly at midnight doesn't run into the next day.
  const endsNextDay = crossesDate && end !== '00:00'
  const preset = presetFor(start, end)?.name

  return {
    label: preset ?? `${start}–${end}`,
    preset,
    startsAt: shift.startsAt,
    endsAt: shift.endsAt,
    start,
    end,
    startMinutes: minutes(start),
    endMinutes: crossesDate ? DAY_MINUTES : minutes(end),
    endsNextDay,
    userIds: [shift.userId],
    lane: 0,
    lanes: 1,
  }
}

/** Gives overlapping blocks side-by-side lanes, reusing a lane once the block in it has ended. */
function assignLanes(sorted: Block[]) {
  let group: Block[] = []
  let laneEnds: number[] = []
  const closeGroup = () => group.forEach((block) => (block.lanes = laneEnds.length))

  for (const block of sorted) {
    if (laneEnds.every((end) => end <= block.startMinutes)) {
      closeGroup()
      group = []
      laneEnds = []
    }
    const free = laneEnds.findIndex((end) => end <= block.startMinutes)
    block.lane = free === -1 ? laneEnds.length : free
    laneEnds[block.lane] = block.endMinutes
    group.push(block)
  }
  closeGroup()
}

/** One block per distinct set of hours among the shifts that start on a day. */
export function dayBlocks(shifts: DayShift[], timeZone: string): Block[] {
  const blocks = new Map<string, Block>()
  for (const shift of shifts) {
    const key = `${shift.startsAt} ${shift.endsAt}`
    const existing = blocks.get(key)
    if (!existing) blocks.set(key, toBlock(shift, timeZone))
    else if (!existing.userIds.includes(shift.userId)) existing.userIds.push(shift.userId)
  }

  const sorted = [...blocks.values()].sort((a, b) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes)
  assignLanes(sorted)
  return sorted
}

/** The hours the calendar shows: the usual day, widened to fit every block. */
export const visibleHours = (blocks: Block[]) => ({
  from: Math.min(USUAL_HOURS.from, ...blocks.map((b) => Math.floor(b.startMinutes / 60))),
  to: Math.max(USUAL_HOURS.to, ...blocks.map((b) => Math.ceil(b.endMinutes / 60))),
})
