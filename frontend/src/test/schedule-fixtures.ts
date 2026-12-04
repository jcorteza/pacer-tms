import type { CurrentStatus, ScheduleWeek, TimeOff } from '../api/types.ts'

/** A week at Reno shaped like the backend's schedule responses. "Today" in these tests is Tue 17 Nov 2026. */

/** The instant a Reno clock shows `time` on `date`. Only for dates on standard time (UTC−8), as this week is. */
export const reno = (date: string, time: string) => new Date(`${date}T${time}:00-08:00`).toISOString()

export const renoShift = (date: string, from: string, to: string) => ({ startsAt: reno(date, from), endsAt: reno(date, to) })

/** Noon in Reno on Tue 17; already Wed 18 in Tokyo, where the tests run. */
export const NOW = new Date('2026-11-17T20:00:00.000Z')
export const WEEK = '2026-11-16'

export const renoWarehouse = { id: 1, name: 'Reno Distribution Center', timezone: 'America/Los_Angeles' }
export const saltLakeWarehouse = { id: 2, name: 'Salt Lake Cross-Dock', timezone: 'America/Denver' }

const member = (id: string, firstName: string, lastName: string, title: string, currentStatus: CurrentStatus) => ({
  id,
  firstName,
  lastName,
  title,
  currentStatus,
})

export const staff = [
  member('s-jamal', 'Jamal', 'Brooks', 'Forklift operator', 'lunch'),
  member('s-ben', 'Ben', 'Carter', 'Shift lead', 'break'),
  member('s-sofia', 'Sofia', 'Marin', 'Picker / packer', 'off'),
  member('s-alina', 'Alina', 'Petrov', 'Receiving clerk', 'on_shift'),
  member('s-kenji', 'Kenji', 'Tanaka', 'Dock loader', 'off'),
]

/** Hours and preset by letter; `A` is a Mid shift adjusted to other hours. */
const HOURS = {
  E: ['05:00', '13:00', 'early'],
  M: ['09:00', '17:00', 'mid'],
  L: ['13:00', '21:00', 'late'],
  A: ['07:00', '12:00', 'mid'],
} as const

/** One entry per day from Mon 16; letters are the shifts that day (two letters are two shifts). */
const ROTA: Record<string, string[]> = {
  's-ben': ['E', 'E', 'EL', 'E', 'E', '', ''], // 48h
  's-alina': ['E', 'E', 'E', '', 'E', 'E', ''], // 40h, leave Thu
  's-jamal': ['M', 'M', 'M', 'M', '', 'L', ''], // 40h
  's-sofia': ['L', '', '', 'L', 'M', '', 'L'], // 32h, vacation Tue and Wed
  's-kenji': ['L', 'M', 'A', 'L', 'L', '', ''], // 37h, sick Tue, adjusted Wed
}

let nextId = 1
const shifts = Object.entries(ROTA).flatMap(([userId, days]) =>
  days.flatMap((letters, day) =>
    [...letters].map((letter) => {
      const [from, to, preset] = HOURS[letter as keyof typeof HOURS]
      return { id: nextId++, userId, preset, ...renoShift(`2026-11-${16 + day}`, from, to) }
    }),
  ),
)

export const timeOff: TimeOff[] = [
  { userId: 's-sofia', type: 'vacation', startDate: '2026-11-17', endDate: '2026-11-18' },
  { userId: 's-alina', type: 'leave', startDate: '2026-11-19', endDate: '2026-11-19' },
  { userId: 's-kenji', type: 'sick', startDate: '2026-11-17', endDate: '2026-11-17' },
]

/**
 * Needed per preset (Early/Mid/Late): weekdays 2/1/1, weekends 1/0/1. People and open slots:
 * Mon 5 of 4, none open. Tue 3 of 4, Late open (Kenji is sick). Wed 4 of 4, none. Thu 4 of 4 but an Early open
 * (Alina on leave). Fri 4 of 4, none. Sat 2 of 2, none. Sun 1 of 2, Early open.
 */
export const renoWeek = { warehouse: renoWarehouse, weekStart: WEEK, staff, shifts, timeOff }

export const emptyWeek = (warehouse = renoWarehouse, weekStart = WEEK): ScheduleWeek => ({
  warehouse,
  weekStart,
  staff,
  shifts: [],
  timeOff: [],
})
