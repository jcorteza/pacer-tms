import { type ReactNode, useState } from 'react'
import type { ScheduleWeek, StaffMember } from '../../api/types.ts'
import { Message } from '../../components/Message.tsx'
import { fullName } from '../team/grouping.ts'
import { timeOffOn } from './availability.ts'
import { CopyDaysPicker } from './CopyDaysPicker.tsx'
import { needsReview } from './copyWeek.ts'
import { ChosenOverwrites, OverwriteAbove, ReviewBar } from './ReviewPanel.tsx'
import { dayName, localDateOf, weekDates } from './dates.ts'
import {
  addShift,
  asShift,
  asShifts,
  canWork,
  changedDates,
  copyDays,
  copyTargets,
  type Draft,
  draftProblems,
  isDirty,
  overlapWarnings,
  removedByHand,
  removedShifts,
  restoreShift,
  shiftsOn,
  weekShifts,
} from './draft.ts'
import { overtimeDates, overtimeHours, scheduledHours, TARGET_HOURS } from './hours.ts'
import { hoursLabel, STATUS_LABELS } from './labels.ts'
import { type ShiftBlock, shiftBlocks } from './layout.ts'
import { PRESETS, presetOf } from './presets.ts'
import { ShiftEditor } from './ShiftEditor.tsx'
import { Icon } from '../../components/Icon.tsx'
import { CalledIn, ReviewLegend, UnsavedLegend, WeekCalendar } from './WeekCalendar.tsx'

type Props = {
  week: ScheduleWeek
  person: StaffMember
  draft: Draft
  today: string
  onChange: (draft: Draft) => void
  toolbar: ReactNode
  /** The overwrites left by copying last week, if any. */
  review: ReactNode
  canCopy: boolean
  /** Told what copying a day to other days did. */
  onCopied: (what: string, dates: string[]) => void
}

/** One person's week as editable days, with a panel for the chosen day. */
export function EmployeeEditor({ week, person, draft, today, onChange, toolbar, review, canCopy, onCopied }: Props) {
  const [selected, setSelected] = useState<string | null>(null)
  const zone = week.warehouse.timezone
  const shifts = asShifts(draft).filter((s) => s.userId === person.id)
  const hours = scheduledHours(shifts)
  const overtime = overtimeDates(shifts, zone)
  const problems = draftProblems(draft)
  /** What the calendar draws: each shift marked if unsaved, plus those removed. */
  const drawn = [
    ...weekShifts(draft).map((s) => ({ ...asShift(draft, s), userId: s.userId, state: isDirty(s) ? ('unsaved' as const) : undefined })),
    ...removedShifts(draft).map((s) => ({ ...asShift(draft, s), state: 'removed' as const })),
  ].filter((s) => s.userId === person.id)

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
      blocks: shiftBlocks(drawn.filter((s) => localDateOf(s.startsAt, zone) === date), zone),
      note:
        !worked && off ? (
          <div className="off-card">{STATUS_LABELS[off]}</div>
        ) : !worked && !past ? (
          <button type="button" className="add-card" aria-label={`Add shift on ${dayName(date)}`} onClick={() => setSelected(date)}>
            + Add shift
          </button>
        ) : undefined,
      blockClass: (block: ShiftBlock) => {
        if (needsReview(draft, date, person.id)) return 'review'
        if (block.state) return `unsaved ${block.state}`
        return block.adjusted ? 'shift-adjusted' : `shift-${block.preset}`
      },
      renderBlock: (block: ShiftBlock) => {
        const times = `${block.start}–${block.end}`
        const id = `shift-${date}-${block.preset}`
        const time = block.state === 'removed' ? <s>{times}</s> : off === 'sick' ? <CalledIn>{times}</CalledIn> : times
        return (
          <button
            type="button"
            className="block-button"
            aria-label={`${past ? 'View' : 'Edit'} ${dayName(date)} ${presetOf(block.preset).name} shift`}
            aria-describedby={id}
            aria-pressed={selected === date}
            onClick={() => setSelected(date)}
          >
            <span className="block" id={id}>
              <span className="block num">{time}</span>
              <span className="block num">{hoursLabel(scheduledHours([block]))}</span>
              {block.state && <span className="visually-hidden">{block.state === 'removed' ? 'removed, unsaved' : 'unsaved'}</span>}
            </span>
          </button>
        )
      },
    }
  })

  const off = selected ? timeOffOn(week.timeOff, person.id, selected) : null
  const dayList = selected ? shiftsOn(draft, person.id, selected) : []
  const removed = removedByHand(draft).filter((s) => s.userId === person.id && s.date === selected)
  const dayPanel = selected && (
    <section className="card schedule-side" aria-label="Edit day">
      <ReviewBar draft={draft} onBack={() => setSelected(null)} />
      <div className="panel-section">
        <div className="panel-head">
          <h2>
            {dayName(selected)} · {fullName(person)}
          </h2>
          <button type="button" className="icon-btn" aria-label="Close" onClick={() => setSelected(null)}>
            <Icon name="close" size={20} />
          </button>
        </div>
        <div>
          <span className="figure">{hoursLabel(hours)}</span>{' '}
          <span className="caption">scheduled this week · target {TARGET_HOURS}h</span>
        </div>
        {hours > TARGET_HOURS && (
          <Message tone="warning">
            {person.firstName} is scheduled for {hoursLabel(hours)}, {hoursLabel(overtimeHours(hours))} over the {TARGET_HOURS}h
            target.
          </Message>
        )}
        {off && <Message>{STATUS_LABELS[off]} on this day.</Message>}
      </div>
      <ChosenOverwrites
        title="Overwrite on this day"
        overwrites={draft.copy?.overwrites.filter((o) => o.userId === person.id && o.date === selected) ?? []}
        draft={draft}
        staff={week.staff}
        onChange={onChange}
      />
      <div className="panel-section">
        <h3>Shifts on this day</h3>
        {dayList.length + removed.length === 0 && <div className="caption">None.</div>}
        {needsReview(draft, selected, person.id) && <OverwriteAbove />}
        {(needsReview(draft, selected, person.id) ? [] : dayList).map((shift) => (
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
        {removed.map((shift) => {
          const { name } = presetOf(shift.preset)
          return (
            <div key={shift.key} className="removed-row">
              <div className="staff-line">
                <s className="strong">
                  {name} {shift.from}–{shift.to}
                </s>
                <span className="tag tag-removed">Removed</span>
              </div>
              <button
                type="button"
                className="btn-secondary"
                aria-label={`Undo removing ${name} shift`}
                onClick={() => onChange(restoreShift(draft, shift.key))}
              >
                Undo
              </button>
            </div>
          )
        })}
        {overlapWarnings(draft, person.id, selected).map((warning) => (
          <Message key={warning} tone="warning">
            {warning}
          </Message>
        ))}
      </div>
      {canWork(draft, person.id, selected) && (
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
      )}
      <CopyDaysPicker
        key={selected}
        targets={canCopy ? copyTargets(selected, draft.today) : null}
        isLocked={(date) => !canWork(draft, person.id, date)}
        buttonLabel="Copy to picked days"
        hint="Replaces the shifts on the picked days."
        onCopy={(dates) => {
          const next = copyDays(draft, person.id, selected, dates)
          onChange(next)
          onCopied(dayName(selected), changedDates(draft, next))
        }}
      />
    </section>
  )

  return (
    <>
      <div className="schedule-layout">
        <WeekCalendar days={days} today={today} toolbar={toolbar} legend={
          <>
            <UnsavedLegend />
            {review && <ReviewLegend />}
          </>
        } />
        {(review || dayPanel) && (
          <div className="schedule-sides">
            {dayPanel || review}
          </div>
        )}
      </div>
    </>
  )
}
