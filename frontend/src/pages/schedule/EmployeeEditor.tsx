import { type ReactNode, useState } from 'react'
import type { ScheduleWeek, StaffMember } from '../../api/types.ts'
import { Message } from '../../components/Message.tsx'
import { fullName } from '../team/grouping.ts'
import { timeOffOn } from './availability.ts'
import { CopyDaysPicker } from './CopyDaysPicker.tsx'
import { dayName, localDateOf, weekDates } from './dates.ts'
import { addShift, asShifts, canWork, copyDays, copyTargets, dayChanged, type Draft, draftProblems, overlapWarnings, shiftsOn } from './draft.ts'
import { overtimeDates, overtimeHours, scheduledHours, TARGET_HOURS } from './hours.ts'
import { hoursLabel, STATUS_LABELS } from './labels.ts'
import { type ShiftBlock, shiftBlocks } from './layout.ts'
import { PRESETS, presetOf } from './presets.ts'
import { ShiftEditor } from './ShiftEditor.tsx'
import { CalledIn, WeekCalendar } from './WeekCalendar.tsx'

type Props = {
  week: ScheduleWeek
  person: StaffMember
  draft: Draft
  today: string
  onChange: (draft: Draft) => void
  toolbar: ReactNode
  canCopy: boolean
}

/** One person's week as editable days, with a panel for the chosen day. */
export function EmployeeEditor({ week, person, draft, today, onChange, toolbar, canCopy }: Props) {
  const [selected, setSelected] = useState<string | null>(null)
  const zone = week.warehouse.timezone
  const shifts = asShifts(draft).filter((s) => s.userId === person.id)
  const hours = scheduledHours(shifts)
  const overtime = overtimeDates(shifts, zone)
  const problems = draftProblems(draft)

  const days = weekDates(week.weekStart).map((date) => {
    const dayShifts = shifts.filter((s) => localDateOf(s.startsAt, zone) === date)
    const off = timeOffOn(week.timeOff, person.id, date)
    const worked = dayShifts.length > 0
    const past = date < draft.today
    const blocks = shiftBlocks(dayShifts, zone)
    const notes = [
      worked ? blocks.map((b) => presetOf(b.preset).name).join(' + ') : off ? 'Not working' : 'Not scheduled',
      worked && blocks.some((b) => b.adjusted) && 'adjusted',
      worked && overtime.includes(date) && 'overtime',
      dayChanged(draft, date, person.id) && 'unsaved',
    ]

    return {
      date,
      header: (
        <>
          <span className={`pill ${worked && overtime.includes(date) ? 'pill-warning' : 'pill-info'}`}>
            {worked ? hoursLabel(scheduledHours(dayShifts)) : off ? STATUS_LABELS[off] : 'Off'}
          </span>
          <span className="caption">{notes.filter(Boolean).join(' · ')}</span>
        </>
      ),
      blocks,
      note:
        !worked && off ? (
          <div className="off-card">{STATUS_LABELS[off]}</div>
        ) : !worked && !past ? (
          <button type="button" className="add-card" aria-label={`Add shift on ${dayName(date)}`} onClick={() => setSelected(date)}>
            + Add shift
          </button>
        ) : undefined,
      blockClass: (block: ShiftBlock) => (block.adjusted ? 'shift-adjusted' : `shift-${block.preset}`),
      renderBlock: (block: ShiftBlock) => {
        const times = `${block.start}–${block.end}`
        const content = (
          <>
            <span className="block num">{off === 'sick' ? <CalledIn>{times}</CalledIn> : times}</span>
            <span className="block num">{hoursLabel(scheduledHours([block]))}</span>
          </>
        )
        return (
          <button
            type="button"
            className="block-button"
            aria-label={`${past ? 'View' : 'Edit'} ${dayName(date)} ${presetOf(block.preset).name} shift`}
            aria-pressed={selected === date}
            onClick={() => setSelected(date)}
          >
            {content}
          </button>
        )
      },
    }
  })

  const off = selected ? timeOffOn(week.timeOff, person.id, selected) : null
  const dayList = selected ? shiftsOn(draft, person.id, selected) : []

  return (
    <>
      <Message>
        <strong>Editing {fullName(person)} only.</strong> Choose a day to add or remove shifts, adjust hours or copy the day.
        Other employees are not affected.
      </Message>
      <div className="schedule-layout">
        <WeekCalendar days={days} today={today} toolbar={toolbar} />
        {selected && (
          <section className="card schedule-side" aria-label="Edit day">
            <div className="panel-section">
              <h2>
                {dayName(selected)} · {fullName(person)}
              </h2>
              <div>
                <span className="figure">{hoursLabel(hours)}</span>{' '}
                <span className="caption">
                  scheduled this week · target {TARGET_HOURS}h
                </span>
              </div>
              {hours > TARGET_HOURS && (
                <Message tone="warning">
                  {person.firstName} is scheduled for {hoursLabel(hours)}, {hoursLabel(overtimeHours(hours))} over the {TARGET_HOURS}h
                  target.
                </Message>
              )}
              {off && <Message>{STATUS_LABELS[off]} on this day.</Message>}
            </div>
            <div className="panel-section">
              <h3>Shifts on this day</h3>
              {dayList.length === 0 && <div className="caption">None.</div>}
              {dayList.map((shift) => (
                <ShiftEditor
                  key={shift.key}
                  draft={draft}
                  shift={shift}
                  workerName={fullName(person)}
                  onChange={onChange}
                  removeLabel={`Remove ${presetOf(shift.preset).name} shift`}
                  canAdjust={!off && selected >= draft.today}
                  readOnly={selected < draft.today}
                  problem={problems[shift.key]}
                />
              ))}
              {overlapWarnings(draft, person.id, selected).map((warning) => (
                <Message key={warning} tone="warning">
                  {warning}
                </Message>
              ))}
            </div>
            {canWork(draft, person.id, selected) && (
              <>
                <div className="panel-section">
                  <h3>Add shift</h3>
                  <div className="day-picks">
                    {PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className="btn-secondary preset-btn"
                        aria-label={`Add ${preset.name} ${preset.from}–${preset.to}`}
                        disabled={dayList.some((s) => s.preset === preset.id)}
                        onClick={() => onChange(addShift(draft, person.id, selected, preset.id))}
                      >
                        <span>{preset.name}</span>
                        <span className="caption">
                          {preset.from}–{preset.to}
                        </span>
                      </button>
                    ))}
                  </div>
                  <div className="caption">Add each preset once, then adjust its hours if needed.</div>
                </div>
              </>
            )}
            <CopyDaysPicker
              key={selected}
              targets={canCopy ? copyTargets(selected, draft.today) : null}
              isLocked={(date) => !canWork(draft, person.id, date)}
              buttonLabel="Copy to picked days"
              hint="Replaces the shifts on the picked days."
              onCopy={(dates) => onChange(copyDays(draft, person.id, selected, dates))}
            />
          </section>
        )}
      </div>
    </>
  )
}
