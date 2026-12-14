import { type ReactNode, useId, useState } from 'react'
import type { PresetId, ScheduleWeek, StaffMember } from '../../api/types.ts'
import { SelectField } from '../../components/fields.tsx'
import { Icon } from '../../components/Icon.tsx'
import { Message } from '../../components/Message.tsx'
import { fullName } from '../team/grouping.ts'
import { dayHeadcount, timeOffOn } from './availability.ts'
import { CopyDaysPicker } from './CopyDaysPicker.tsx'
import { needsReview, overwritesOn } from './copyWeek.ts'
import { ChosenOverwrites, OverwriteAbove, ReviewBar } from './ReviewPanel.tsx'
import { dayName, localDateOf, weekDates } from './dates.ts'
import { DayLabel } from './DayLabel.tsx'
import {
  addShift,
  asShift,
  asShifts,
  changedDates,
  canWork,
  copyShift,
  copyTargets,
  type Draft,
  type DraftShift,
  draftProblems,
  isDirty,
  overlapWarnings,
  removedByHand,
  removedShifts,
  restoreShift,
} from './draft.ts'
import { overtimeHours, scheduledHours, TARGET_HOURS } from './hours.ts'
import { hoursLabel, STATUS_LABELS } from './labels.ts'
import { type PresetBlock, presetBlocks } from './layout.ts'
import { presetOf } from './presets.ts'
import { ShiftEditor } from './ShiftEditor.tsx'
import { CalledIn, ReviewLegend, UnsavedLegend, WeekCalendar } from './WeekCalendar.tsx'

type Props = {
  week: ScheduleWeek
  draft: Draft
  today: string
  onChange: (draft: Draft) => void
  toolbar: ReactNode
  /** The overwrites left by copying last week, if any. */
  review: ReactNode
  canCopy: boolean
  /** Told what copying a shift to other days did. */
  onCopied: (what: string, dates: string[]) => void
}

/** One preset on one day. */
type Selection = { date: string; preset: PresetId }

type PersonProps = {
  draft: Draft
  shift: DraftShift
  person: StaffMember
  blockName: string
  onChange: (draft: Draft) => void
  problem?: string
}

function PersonOnShift({ draft, shift, person, blockName, onChange, problem }: PersonProps) {
  const nameId = useId()
  const pending = needsReview(draft, shift.date, person.id)
  const calledIn = timeOffOn(draft.timeOff, person.id, shift.date) === 'sick'

  return (
    <li aria-labelledby={nameId} className="panel-person">
      <div className="staff-line">
        <h3 id={nameId}>{fullName(person)}</h3>
        {shift.id === undefined && <span className="tag tag-new">New</span>}
        {calledIn && <span className="pill pill-warning">Called in</span>}
        {pending && <OverwriteAbove />}
      </div>
      <div className="caption">{person.title}</div>
      {!pending && (
      <ShiftEditor
        draft={draft}
        shift={shift}
        workerName={fullName(person)}
        onChange={onChange}
        removeLabel={`Remove ${fullName(person)} from ${blockName}`}
        canAdjust={canWork(draft, person.id, shift.date)}
        readOnly={shift.date < draft.today}
        problem={problem}
      />
      )}
      {overlapWarnings(draft, person.id, shift.date).map((warning) => (
        <Message key={warning} tone="warning" plain>
          {warning}
        </Message>
      ))}
    </li>
  )
}

type RemovedProps = { person: StaffMember; blockName: string; onUndo: () => void }

/** Someone taken off the shift but not yet saved. */
function RemovedPerson({ person, blockName, onUndo }: RemovedProps) {
  const nameId = useId()

  return (
    <li aria-labelledby={nameId} className="removed-row">
      <div>
        <div className="staff-line">
          <h3 id={nameId}>
            <s>{fullName(person)}</s>
          </h3>
          <span className="tag tag-removed">Removed</span>
        </div>
        <div className="caption">{person.title}</div>
      </div>
      <button type="button" className="btn-secondary" aria-label={`Undo removing ${fullName(person)} from ${blockName}`} onClick={onUndo}>
        Undo
      </button>
    </li>
  )
}

type PanelProps = Pick<Props, 'week' | 'draft' | 'onChange' | 'canCopy' | 'onCopied'> & {
  selection: Selection
  onClose: () => void
}

function ShiftPanel({ week, draft, selection, onChange, canCopy, onCopied, onClose }: PanelProps) {
  const [adding, setAdding] = useState('')
  const { date, preset } = selection
  const { name, from, to } = presetOf(preset)
  const problems = draftProblems(draft)
  const shifts = asShifts(draft)

  const person = (id: string) => week.staff.find((p) => p.id === id)!
  const onShift = draft.shifts
    .filter((s) => s.date === date && s.preset === preset)
    .sort((a, b) => person(a.userId).firstName.localeCompare(person(b.userId).firstName))
  const removed = removedByHand(draft).filter((s) => s.date === date && s.preset === preset)
  const listed = [...onShift, ...removed]
  // Someone removed comes back with Undo, not by being added again.
  const available = week.staff.filter((p) => canWork(draft, p.id, date) && !listed.some((s) => s.userId === p.id))
  const away = week.staff.flatMap((p) => {
    const off = timeOffOn(week.timeOff, p.id, date)
    return off ? [`${fullName(p)} ${off === 'sick' ? 'called in' : `is ${STATUS_LABELS[off].toLowerCase()}`}.`] : []
  })
  const overTarget = onShift.flatMap(({ userId }) => {
    const hours = scheduledHours(shifts.filter((s) => s.userId === userId))
    return hours > TARGET_HOURS
      ? [`${fullName(person(userId))} would be at ${hoursLabel(hours)} this week, ${hoursLabel(overtimeHours(hours))} over the ${TARGET_HOURS}h target.`]
      : []
  })

  return (
    <section className="card schedule-side" aria-label="Edit shift">
      <ReviewBar draft={draft} onBack={onClose} />
      <div className="panel-section panel-head">
        <div>
          <h2>
            {dayName(date)} · {name} shift
          </h2>
          <div className="caption num">
            {from}–{to}
          </div>
        </div>
        <button type="button" className="icon-btn" aria-label="Close" onClick={onClose}>
          <Icon name="close" size={20} />
        </button>
      </div>
      <ChosenOverwrites
        title="Overwrite on this shift"
        overwrites={overwritesOn(draft, date, preset)}
        draft={draft}
        staff={week.staff}
        onChange={onChange}
      />
      <div className="panel-section">
        <h3>People on this shift ({onShift.length})</h3>
        <ul className="panel-people">
          {onShift.map((shift) => (
            <PersonOnShift
              key={shift.key}
              draft={draft}
              shift={shift}
              person={person(shift.userId)}
              blockName={`${dayName(date)} ${name}`}
              onChange={onChange}
              problem={problems[shift.key]}
            />
          ))}
          {removed.map((shift) => (
            <RemovedPerson
              key={shift.key}
              person={person(shift.userId)}
              blockName={`${dayName(date)} ${name}`}
              onUndo={() => onChange(restoreShift(draft, shift.key))}
            />
          ))}
        </ul>
        {overTarget.map((warning) => (
          <Message key={warning} tone="warning">
            {warning}
          </Message>
        ))}
      </div>
      {date >= draft.today && (
        <div className="panel-section">
          <div className="row add-person">
            <SelectField
              label="Add person"
              placeholder={available.length ? 'Choose a person' : 'No one else is available'}
              options={available.map((p) => ({ value: p.id, label: fullName(p) }))}
              value={adding}
              onChange={setAdding}
            />
            <button
              type="button"
              className="btn-secondary"
              disabled={!adding}
              onClick={() => {
                onChange(addShift(draft, adding, date, preset))
                setAdding('')
              }}
            >
              Add
            </button>
          </div>
          {away.length > 0 && <div className="caption">{away.join(' ')}</div>}
        </div>
      )}
      <CopyDaysPicker
        key={`${date} ${preset}`}
        targets={canCopy ? copyTargets(date, draft.today) : null}
        buttonLabel="Copy shift"
        hint="Anyone already working those hours, or on that preset, is skipped."
        onCopy={(dates) => {
          const next = copyShift(draft, date, preset, dates)
          onChange(next)
          onCopied(`${dayName(date)} ${name} shift`, changedDates(draft, next))
        }}
      />
    </section>
  )
}

/** The whole team's week as editable blocks, with a panel for the chosen one. */
export function TeamEditor({ week, draft, today, onChange, toolbar, review, canCopy, onCopied }: Props) {
  const [selected, setSelected] = useState<Selection | null>(null)
  const zone = week.warehouse.timezone
  const shifts = asShifts(draft)
  const removed = removedShifts(draft).map((s) => asShift(draft, s))
  const firstName = (id: string) => week.staff.find((p) => p.id === id)!.firstName

  const days = weekDates(week.weekStart).map((date) => {
    const headcount = dayHeadcount(date, shifts, week.timeOff, zone)
    const { open } = headcount
    const past = date < draft.today

    const chip = (id: string, preset: PresetId) => {
      const shift = draft.shifts.find((s) => s.userId === id && s.date === date && s.preset === preset)!
      const unsaved = isDirty(shift)
      const mark = needsReview(draft, date, id) ? ' review' : unsaved ? ' new' : ''
      return { unsaved, className: `block name-chip${mark}` }
    }

    const names = (block: PresetBlock) => (
      <>
        {[...block.userIds, ...block.removedIds]
          .sort((a, b) => firstName(a).localeCompare(firstName(b)))
          .map((id) => {
            if (block.removedIds.includes(id)) {
              return (
                <span key={id} className="block name-chip removed">
                  <s>{firstName(id)}</s>
                  <span className="visually-hidden"> removed, unsaved</span>
                </span>
              )
            }
            const { unsaved, className } = chip(id, block.preset)
            return (
              <span key={id} className={className}>
                {timeOffOn(week.timeOff, id, date) === 'sick' ? <CalledIn>{firstName(id)}</CalledIn> : <span>{firstName(id)}</span>}
                {block.adjustedIds.includes(id) && <Icon name="schedule" size={12} />}
                {unsaved && <span className="visually-hidden"> unsaved</span>}
              </span>
            )
          })}
        {Array.from({ length: block.open }, (_, i) => (
          <span key={`open-${i}`} className="block open-slot">
            Open
          </span>
        ))}
      </>
    )

    return {
      date,
      header: <DayLabel headcount={headcount} />,
      blocks: presetBlocks(shifts.filter((s) => localDateOf(s.startsAt, zone) === date), zone, open, removed.filter((s) => localDateOf(s.startsAt, zone) === date)),
      renderBlock: (block: PresetBlock) => (
        <button
          type="button"
          className="block-button"
          aria-label={`${past ? 'View' : 'Edit'} ${dayName(date)} ${block.label} shift`}
          aria-pressed={selected?.date === date && selected.preset === block.preset}
          aria-describedby={`names-${date}-${block.preset}`}
          onClick={() => setSelected({ date, preset: block.preset })}
        >
          <span className="block" id={`names-${date}-${block.preset}`}>
            {names(block)}
          </span>
        </button>
      ),
    }
  })

  return (
    <>
      <div className="schedule-layout">
        <WeekCalendar days={days} today={today} toolbar={toolbar} legend={
          <>
            <UnsavedLegend />
            {review && <ReviewLegend />}
          </>
        } />
        {(review || selected) && (
          <div className="schedule-sides">
            {!selected && review}
            {selected && (
              <ShiftPanel
                key={`${selected.date} ${selected.preset}`}
                week={week}
                draft={draft}
                selection={selected}
                onChange={onChange}
                canCopy={canCopy}
                onCopied={onCopied}
                onClose={() => setSelected(null)}
              />
            )}
          </div>
        )}
      </div>
    </>
  )
}
