import { Link, type To } from 'react-router'
import type { ScheduleWeek, StaffMember } from '../../api/types.ts'
import { Icon } from '../../components/Icon.tsx'
import { Message } from '../../components/Message.tsx'
import { fullName } from '../team/grouping.ts'
import { dayHeadcount, timeOffOn } from './availability.ts'
import { dayName, localDateOf, weekDates, weekLabel } from './dates.ts'
import { overtimeHours, scheduledHours, TARGET_HOURS, timeOffHours } from './hours.ts'
import { hoursLabel } from './labels.ts'
import { type PresetBlock, presetBlocks } from './layout.ts'
import { weekNeeds } from './presets.ts'
import { CalledIn, WeekCalendar } from './WeekCalendar.tsx'

/** The hours bar's full width. */
const BAR_HOURS = 48

const joined = (parts: string[]) =>
  parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts.join('')

type Headcount = ReturnType<typeof dayHeadcount> & { date: string }

function caption({ state, openCount, count, need }: Headcount) {
  if (state === 'short') return `${openCount} open`
  return state === 'over' ? `${count - need} over` : 'Covered'
}

function ShortWarning({ week, short }: { week: ScheduleWeek; short: Headcount[] }) {
  if (short.length === 0) return null
  const sick = short.flatMap(({ date }) =>
    week.staff
      .filter((person) => timeOffOn(week.timeOff, person.id, date) === 'sick')
      .map((person) => `${fullName(person)} called in on ${dayName(date)}.`),
  )
  return (
    <Message tone="warning">
      <strong>
        {joined(short.map(({ date }) => dayName(date)))} {short.length === 1 ? 'has' : 'have'} open shifts to fill.
      </strong>{' '}
      {sick.join(' ')}
    </Message>
  )
}

function HoursRow({ week, person, onPick }: { week: ScheduleWeek; person: StaffMember; onPick: () => void }) {
  const hours = scheduledHours(week.shifts.filter((s) => s.userId === person.id))
  const overtime = overtimeHours(hours)
  const off = timeOffHours(week.timeOff, person.id, week.weekStart)

  return (
    <button type="button" className="staff-row" onClick={onPick}>
      <span className="staff-line">
        <span className="strong">{fullName(person)}</span>
        <span className="strong num">{hoursLabel(hours)}</span>
      </span>
      <span className="staff-line">
        <span className="caption">{person.title}</span>
        {overtime > 0 && <span className="pill pill-warning">+{hoursLabel(overtime)} overtime</span>}
        {off.leave > 0 && <span className="caption">{hoursLabel(off.leave)} leave</span>}
        {off.vacation > 0 && <span className="caption">{hoursLabel(off.vacation)} vacation</span>}
      </span>
      <span className="hours-bar" aria-hidden="true">
        <span className="hours-fill" style={{ width: `${Math.min(100, (hours / BAR_HOURS) * 100)}%` }} />
        <span className="hours-target" style={{ left: `${(TARGET_HOURS / BAR_HOURS) * 100}%` }} />
      </span>
    </button>
  )
}

type Props = {
  week: ScheduleWeek
  today: string
  onPick: (userId: string) => void
  /** Where one person's view is. */
  employeeView: (userId: string) => To
}

/** Everyone's week: the calendar, what's open, and each person's hours. */
export function TeamWeek({ week, today, onPick, employeeView }: Props) {
  const zone = week.warehouse.timezone
  const people = new Map(week.staff.map((p) => [p.id, p]))
  const unscheduled = week.shifts.length === 0
  const needs = weekNeeds(week.weekStart)
  const headcounts = weekDates(week.weekStart).map((date) => ({ date, ...dayHeadcount(date, week.shifts, week.timeOff, zone) }))

  const renderNames = (block: PresetBlock, date: string) => (
    <ul className="shift-names">
      {block.userIds
        .map((id) => people.get(id)!)
        .sort((a, b) => a.firstName.localeCompare(b.firstName))
        .map((person) => (
          <li key={person.id}>
            {timeOffOn(week.timeOff, person.id, date) === 'sick' ? <CalledIn>{person.firstName}</CalledIn> : person.firstName}
            {block.adjustedIds.includes(person.id) && (
              <Link className="adjusted-link" to={employeeView(person.id)} aria-label={`${fullName(person)} has adjusted hours`}>
                <Icon name="schedule" size={12} />
              </Link>
            )}
          </li>
        ))}
      {Array.from({ length: block.open }, (_, i) => (
        <li key={`open-${i}`} className="open-slot">
          Open
        </li>
      ))}
    </ul>
  )

  const days = headcounts.map((headcount) => {
    const { date, count, need, state, open } = headcount
    const tone = unscheduled ? 'pill-empty' : state === 'short' ? 'pill-warning' : 'pill-status'
    return {
      date,
      header: (
        <>
          <span className={`pill ${tone}`}>
            <Icon name={state === 'short' ? 'alert' : 'checkcircle'} size={16} />
            <span className="num">
              {count} of {need}
            </span>
          </span>
          {!unscheduled && <span className="caption">{caption(headcount)}</span>}
        </>
      ),
      blocks: presetBlocks(week.shifts.filter((s) => localDateOf(s.startsAt, zone) === date), zone, open),
      renderBlock: (block: PresetBlock) => renderNames(block, date),
    }
  })

  return (
    <>
      {unscheduled ? (
        <Message>
          <strong>Nothing is scheduled for {weekLabel(week.weekStart)}.</strong> {needs.total} shifts are needed across Early, Mid
          and Late.
        </Message>
      ) : (
        <ShortWarning week={week} short={headcounts.filter((h) => h.state === 'short')} />
      )}
      <div className="schedule-layout">
        <WeekCalendar days={days} today={today} />
        <section className="card schedule-side" aria-label="Hours this week">
          <div className="side-head">
            <h2>Hours this week</h2>
            <span className="caption">Target {TARGET_HOURS}h each</span>
          </div>
          {unscheduled && (
            <div className="side-needs">
              <span className="strong">Shifts needed this week</span>
              <span className="num">{`Early ${needs.early} · Mid ${needs.mid} · Late ${needs.late}`}</span>
            </div>
          )}
          <div className="side-list">
            {week.staff.map((person) => (
              <HoursRow key={person.id} week={week} person={person} onPick={() => onPick(person.id)} />
            ))}
          </div>
        </section>
      </div>
    </>
  )
}
