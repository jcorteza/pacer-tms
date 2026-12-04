/** Where shifts sit in a day column of the calendar. */
import type { PresetId, Shift } from '../../api/types.ts'
import { localDateOf, localTimeOf } from './dates.ts'
import { isAdjusted, type PerPreset, presetOf, PRESETS } from './presets.ts'

const DAY_MINUTES = 24 * 60
const USUAL_HOURS = { from: 5, to: 22 }

export type Block = {
  preset: PresetId
  label: string
  /** Clock times at the warehouse. */
  start: string
  end: string
  startMinutes: number
  endMinutes: number
  endsNextDay: boolean
  /** Which column the block takes among those overlapping it, and how many there are. */
  lane: number
  lanes: number
}

/** The team view: everyone on a preset together, at the preset's hours. */
export type PresetBlock = Block & { userIds: string[]; adjustedIds: string[]; removedIds: string[]; open: number }

/** How an edited shift differs from what's saved. */
export type EditState = 'unsaved' | 'removed'

/** One person's shift, at its real hours. */
export type ShiftBlock = Block & { adjusted: boolean; startsAt: string; endsAt: string; state?: EditState }

type DayShift = Pick<Shift, 'userId' | 'preset' | 'startsAt' | 'endsAt'> & { state?: EditState }

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))

const byTime = (a: Block, b: Block) => a.startMinutes - b.startMinutes || a.endMinutes - b.endMinutes

/** Gives overlapping blocks side-by-side lanes, reusing a lane once the block in it has ended. */
function assignLanes<T extends Block>(blocks: T[]) {
  const sorted = [...blocks].sort(byTime)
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
  return sorted
}

/** A block for each preset that has someone on it or still needs someone, among the shifts that start on a day. */
export function presetBlocks(shifts: DayShift[], timeZone: string, open: PerPreset, removed: DayShift[] = []): PresetBlock[] {
  const blocks = PRESETS.map(({ id, name, from, to }) => {
    const onPreset = shifts.filter((s) => s.preset === id)
    const idsOf = (list: DayShift[]) => [...new Set(list.map((s) => s.userId))]
    return {
      preset: id,
      label: name,
      start: from,
      end: to,
      startMinutes: minutes(from),
      endMinutes: minutes(to),
      endsNextDay: false,
      userIds: idsOf(onPreset),
      adjustedIds: idsOf(onPreset.filter((s) => isAdjusted(s, timeZone))),
      removedIds: idsOf(removed.filter((s) => s.preset === id)),
      open: open[id],
      lane: 0,
      lanes: 1,
    }
  })
  return assignLanes(blocks.filter((block) => block.userIds.length > 0 || block.removedIds.length > 0 || block.open > 0))
}

function shiftBlock(shift: DayShift, timeZone: string): ShiftBlock {
  const start = localTimeOf(shift.startsAt, timeZone)
  const end = localTimeOf(shift.endsAt, timeZone)
  const crossesDate = localDateOf(shift.endsAt, timeZone) !== localDateOf(shift.startsAt, timeZone)
  const adjusted = isAdjusted(shift, timeZone)
  const { name } = presetOf(shift.preset)

  return {
    preset: shift.preset,
    label: adjusted ? `${name}, adjusted` : name,
    adjusted,
    startsAt: shift.startsAt,
    endsAt: shift.endsAt,
    state: shift.state,
    start,
    end,
    startMinutes: minutes(start),
    // A block is cut off at the end of its day; ending exactly at midnight doesn't count as running on.
    endMinutes: crossesDate ? DAY_MINUTES : minutes(end),
    endsNextDay: crossesDate && end !== '00:00',
    lane: 0,
    lanes: 1,
  }
}

/** One person's blocks for the shifts that start on a day. */
export const shiftBlocks = (shifts: DayShift[], timeZone: string) => assignLanes(shifts.map((s) => shiftBlock(s, timeZone)))

/** The hours the calendar shows: the usual day, widened to fit every block. */
export const visibleHours = (blocks: Block[]) => ({
  from: Math.min(USUAL_HOURS.from, ...blocks.map((b) => Math.floor(b.startMinutes / 60))),
  to: Math.max(USUAL_HOURS.to, ...blocks.map((b) => Math.ceil(b.endMinutes / 60))),
})
