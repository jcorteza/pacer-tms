import type { ScheduleWeek, StaffMember } from '../../api/types.ts'
import { Icon } from '../../components/Icon.tsx'
import { Message } from '../../components/Message.tsx'
import { fullName } from '../team/grouping.ts'
import { dayHeadcount, timeOffOn } from './availability.ts'
import { dayName, localDateOf, weekDates } from './dates.ts'
import { overtimeHours, scheduledHours, TARGET_HOURS, timeOffHours } from './hours.ts'
import { hoursLabel } from './labels.ts'
import { dayBlocks } from './layout.ts'
import { CalledIn, WeekCalendar } from './WeekCalendar.tsx'

/** The hours bar's full width. */
const BAR_HOURS = 48

const joined = (parts: string[]) =>
  parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts.join('')

type Headcount = ReturnType<typeof dayHeadcount> & { date: string }

const caption = ({ state, difference }: Headcount) =>
  state === 'covered' ? 'Covered' : `${difference} ${state}`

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
        {joined(short.map(({ date }) => dayName(date)))} {short.length === 1 ? 'is' : 'are'} below the needed headcount.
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

/** Everyone's week: the calendar, what's short, and each person's hours. */
export function TeamWeek({ week, today, onPick }: { week: ScheduleWeek; today: string; onPick: (userId: string) => void }) {
  const zone = week.warehouse.timezone
  const firstNames = new Map(week.staff.map((p) => [p.id, p.firstName]))
  const headcounts = weekDates(week.weekStart).map((date) => ({ date, ...dayHeadcount(date, week.shifts, week.timeOff, zone) }))

  const days = headcounts.map((headcount) => {
    const { date, count, need, state } = headcount
    return {
      date,
      header: (
        <>
          <span className={`pill ${state === 'short' ? 'pill-warning' : 'pill-status'}`}>
            <Icon name={state === 'short' ? 'alert' : 'checkcircle'} size={16} />
            <span className="num">
              {count} of {need}
            </span>
          </span>
          <span className="caption">{caption(headcount)}</span>
        </>
      ),
      blocks: dayBlocks(week.shifts.filter((s) => localDateOf(s.startsAt, zone) === date), zone),
      renderBlock: ({ userIds }: { userIds: string[] }) => (
        <ul className="shift-names">
          {userIds
            .map((id) => ({ id, name: firstNames.get(id) ?? '', sick: timeOffOn(week.timeOff, id, date) === 'sick' }))
            .sort((a, b) => a.name.localeCompare(b.name))
            .map(({ id, name, sick }) => (
              <li key={id}>{sick ? <CalledIn>{name}</CalledIn> : name}</li>
            ))}
        </ul>
      ),
    }
  })

  return (
    <>
      <ShortWarning week={week} short={headcounts.filter((h) => h.state === 'short')} />
      <div className="schedule-layout">
        <WeekCalendar days={days} today={today} />
        <section className="card schedule-side" aria-label="Hours this week">
          <div className="side-head">
            <h2>Hours this week</h2>
            <span className="caption">Target {TARGET_HOURS}h each</span>
          </div>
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
