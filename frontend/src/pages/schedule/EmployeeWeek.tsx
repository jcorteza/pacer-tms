import type { ScheduleWeek, StaffMember } from '../../api/types.ts'
import type { ReactNode } from 'react'
import { Link, type To } from 'react-router'
import { Icon } from '../../components/Icon.tsx'
import { fullName } from '../team/grouping.ts'
import { statusOn, timeOffOn } from './availability.ts'
import { localDateOf, weekDates } from './dates.ts'
import { overtimeDates, overtimeHours, scheduledHours, TARGET_HOURS, timeOffHours } from './hours.ts'
import { hoursLabel, STATUS_LABELS } from './labels.ts'
import { type ShiftBlock, shiftBlocks } from './layout.ts'
import { isAdjusted, presetOf } from './presets.ts'
import { CalledIn, WeekCalendar } from './WeekCalendar.tsx'

type Props = {
  week: ScheduleWeek
  person: StaffMember
  today: string
  onPick: (userId: string) => void
  /** Where the whole team's view is. */
  teamView: To
  toolbar: ReactNode
}

function againstTarget(hours: number) {
  if (hours > TARGET_HOURS) return <span className="pill pill-warning">+{hoursLabel(overtimeHours(hours))} overtime</span>
  return <span className="strong">{hours === TARGET_HOURS ? 'On target' : `${hoursLabel(TARGET_HOURS - hours)} under`}</span>
}

function Summary({ week, person, today, teamView }: Omit<Props, 'onPick' | 'toolbar'>) {
  const shifts = week.shifts.filter((s) => s.userId === person.id)
  const hours = scheduledHours(shifts)
  const off = timeOffHours(week.timeOff, person.id, week.weekStart)
  const offText = [off.leave && `${hoursLabel(off.leave)} leave`, off.vacation && `${hoursLabel(off.vacation)} vacation`]
    .filter(Boolean)
    .join(' · ')
  const adjusted = shifts.filter((s) => isAdjusted(s, week.warehouse.timezone)).length
  // Only this week's time off is loaded, so "now" can only be worked out on the week holding today.
  const showsToday = weekDates(week.weekStart).includes(today)

  return (
    <section className="card summary" aria-label="Employee summary">
      <div className="person">
        <span className="avatar" aria-hidden="true">
          {person.firstName.charAt(0)}
          {person.lastName.charAt(0)}
        </span>
        <div>
          <h2>{fullName(person)}</h2>
          <div className="caption">{person.title}</div>
        </div>
      </div>
      {showsToday && (
        <div>
          <div className="caption">Status now</div>
          <span className="pill pill-info">{STATUS_LABELS[statusOn(person, week.timeOff, today)]}</span>
        </div>
      )}
      <div>
        <div className="caption">Scheduled hours</div>
        <div className="figure">{hoursLabel(hours)}</div>
      </div>
      <div>
        <div className="caption">Shifts</div>
        <div className="figure">{shifts.length}</div>
      </div>
      {adjusted > 0 && (
        <div>
          <div className="caption">Adjusted shifts</div>
          <div className="figure">{adjusted}</div>
        </div>
      )}
      <div>
        <div className="caption">Against {TARGET_HOURS}h target</div>
        {againstTarget(hours)}
      </div>
      {offText && (
        <div>
          <div className="caption">Time off this week</div>
          <span className="strong">{offText}</span>
        </div>
      )}
      <Link className="icon-btn summary-close" to={teamView} aria-label="Show everyone" title="Show everyone">
        <Icon name="close" size={20} />
      </Link>
    </section>
  )
}

/** One person's week, with the others listed for switching. */
export function EmployeeWeek({ week, person, today, onPick, teamView, toolbar }: Props) {
  const zone = week.warehouse.timezone
  const shifts = week.shifts.filter((s) => s.userId === person.id)
  const overtime = overtimeDates(shifts, zone)

  const days = weekDates(week.weekStart).map((date) => {
    const dayShifts = shifts.filter((s) => localDateOf(s.startsAt, zone) === date)
    const blocks = shiftBlocks(dayShifts, zone)
    const off = timeOffOn(week.timeOff, person.id, date)
    const isOvertime = overtime.includes(date) && dayShifts.length > 0
    const worked = dayShifts.length > 0

    const pill = worked ? hoursLabel(scheduledHours(dayShifts)) : off ? STATUS_LABELS[off] : 'Off'
    const notes = [
      blocks.map((b) => presetOf(b.preset).name).join(' + '),
      blocks.some((b) => b.adjusted) && 'adjusted',
      isOvertime && 'overtime',
    ]
    const text = worked ? notes.filter(Boolean).join(' · ') : off ? 'Not working' : 'Not scheduled'

    return {
      date,
      header: (
        <>
          <span className={`pill ${isOvertime ? 'pill-warning' : 'pill-info'}`}>{pill}</span>
          <span className="caption">{text}</span>
        </>
      ),
      blocks,
      note: off && !worked ? <div className="off-card">{STATUS_LABELS[off]}</div> : undefined,
      blockClass: (block: ShiftBlock) => (block.adjusted ? 'shift-adjusted' : `shift-${block.preset}`),
      renderBlock: (block: ShiftBlock) => {
        const times = `${block.start}–${block.end}`
        return (
          <>
            <div className="num">{off === 'sick' ? <CalledIn>{times}</CalledIn> : times}</div>
            <div className="num">{hoursLabel(scheduledHours([block]))}</div>
          </>
        )
      },
    }
  })

  return (
    <>
      <Summary week={week} person={person} today={today} teamView={teamView} />
      <div className="schedule-layout">
        <WeekCalendar
          days={days}
          today={today}
          toolbar={toolbar}
          legend={
            <span>
              <span aria-hidden="true" className="legend-swatch shift-adjusted" />
              Adjusted hours
            </span>
          }
        />
        <section className="card schedule-side" aria-label="Employees">
          <div className="side-head">
            <h2>Employees</h2>
            <span className="caption">Pick one to filter</span>
          </div>
          <div className="side-list">
            {week.staff.map((other) => (
              <button
                key={other.id}
                type="button"
                className="staff-row"
                aria-pressed={other.id === person.id}
                onClick={() => onPick(other.id)}
              >
                <span className="staff-line">
                  <span className="strong">{fullName(other)}</span>
                  <span className="strong num">{hoursLabel(scheduledHours(week.shifts.filter((s) => s.userId === other.id)))}</span>
                </span>
                <span className="staff-line">
                  <span className="caption">{other.title}</span>
                  {week.shifts.some((s) => s.userId === other.id && isAdjusted(s, zone)) && (
                    <span className="pill pill-adjusted">
                      <Icon name="schedule" size={12} />
                      Adjusted
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </>
  )
}
