import { type ReactNode, useId, useState } from 'react'
import type { PresetId, ScheduleWeek, StaffMember } from '../../api/types.ts'
import { SelectField } from '../../components/fields.tsx'
import { Icon } from '../../components/Icon.tsx'
import { Message } from '../../components/Message.tsx'
import { fullName } from '../team/grouping.ts'
import { dayHeadcount, timeOffOn } from './availability.ts'
import { CopyDaysPicker } from './CopyDaysPicker.tsx'
import { dayName, localDateOf, weekDates } from './dates.ts'
import { DayLabel } from './DayLabel.tsx'
import {
  addShift,
  asShifts,
  canWork,
  copyShift,
  copyTargets,
  dayChanged,
  type Draft,
  type DraftShift,
  draftProblems,
  overlapWarnings,
} from './draft.ts'
import { overtimeHours, scheduledHours, TARGET_HOURS } from './hours.ts'
import { hoursLabel, STATUS_LABELS } from './labels.ts'
import { type PresetBlock, presetBlocks } from './layout.ts'
import { presetOf } from './presets.ts'
import { ShiftEditor } from './ShiftEditor.tsx'
import { CalledIn, WeekCalendar } from './WeekCalendar.tsx'

type Props = {
  week: ScheduleWeek
  draft: Draft
  today: string
  onChange: (draft: Draft) => void
  toolbar: ReactNode
  canCopy: boolean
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
  const calledIn = timeOffOn(draft.timeOff, person.id, shift.date) === 'sick'

  return (
    <li aria-labelledby={nameId} className="panel-person">
      <div className="staff-line">
        <h3 id={nameId}>{fullName(person)}</h3>
        {shift.id === undefined && <span className="pill pill-info">New</span>}
        {calledIn && <span className="pill pill-warning">Called in</span>}
      </div>
      <div className="caption">{person.title}</div>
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
      {overlapWarnings(draft, person.id, shift.date).map((warning) => (
        <Message key={warning} tone="warning" plain>
          {warning}
        </Message>
      ))}
    </li>
  )
}

type PanelProps = Pick<Props, 'week' | 'draft' | 'onChange' | 'canCopy'> & { selection: Selection }

function ShiftPanel({ week, draft, selection, onChange, canCopy }: PanelProps) {
  const [adding, setAdding] = useState('')
  const { date, preset } = selection
  const { name, from, to } = presetOf(preset)
  const problems = draftProblems(draft)
  const shifts = asShifts(draft)

  const person = (id: string) => week.staff.find((p) => p.id === id)!
  const onShift = draft.shifts
    .filter((s) => s.date === date && s.preset === preset)
    .sort((a, b) => person(a.userId).firstName.localeCompare(person(b.userId).firstName))
  const available = week.staff.filter((p) => canWork(draft, p.id, date) && !onShift.some((s) => s.userId === p.id))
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
      <div className="panel-section">
        <h2>
          {dayName(date)} · {name} shift
        </h2>
        <div className="caption num">
          {from}–{to}
        </div>
      </div>
      <div className="panel-section">
        <div className="strong">People on this shift ({onShift.length})</div>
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
        </ul>
        {overTarget.map((warning) => (
          <Message key={warning} tone="warning">
            {warning}
          </Message>
        ))}
      </div>
      {date >= draft.today && (
        <div className="panel-section">
          <div className="add-person">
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
        onCopy={(dates) => onChange(copyShift(draft, date, preset, dates))}
      />
    </section>
  )
}

/** The whole team's week as editable blocks, with a panel for the chosen one. */
export function TeamEditor({ week, draft, today, onChange, toolbar, canCopy }: Props) {
  const [selected, setSelected] = useState<Selection | null>(null)
  const zone = week.warehouse.timezone
  const shifts = asShifts(draft)
  const firstName = (id: string) => week.staff.find((p) => p.id === id)!.firstName

  const days = weekDates(week.weekStart).map((date) => {
    const headcount = dayHeadcount(date, shifts, week.timeOff, zone)
    const { open } = headcount
    const past = date < draft.today

    const names = (block: PresetBlock) => (
      <>
        {[...block.userIds]
          .sort((a, b) => firstName(a).localeCompare(firstName(b)))
          .map((id) => {
            const isNew = draft.shifts.some((s) => s.userId === id && s.date === date && s.preset === block.preset && s.id === undefined)
            return (
              <span key={id} className={`block name-chip${isNew ? ' new' : ''}`}>
                {timeOffOn(week.timeOff, id, date) === 'sick' ? <CalledIn>{firstName(id)}</CalledIn> : <span>{firstName(id)}</span>}
                {block.adjustedIds.includes(id) && <Icon name="schedule" size={12} />}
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
      header: (
        <>
          <DayLabel headcount={headcount} />
          {dayChanged(draft, date) && <span className="caption">unsaved</span>}
        </>
      ),
      blocks: presetBlocks(shifts.filter((s) => localDateOf(s.startsAt, zone) === date), zone, open),
      renderBlock: (block: PresetBlock) => (
        <button
          type="button"
          className="block-button"
          aria-label={`${past ? 'View' : 'Edit'} ${dayName(date)} ${block.label} shift`}
          aria-pressed={selected?.date === date && selected.preset === block.preset}
          onClick={() => setSelected({ date, preset: block.preset })}
        >
          {names(block)}
        </button>
      ),
    }
  })

  return (
    <>
      <Message>
        <strong>Editing the whole team.</strong> Choose a shift to change who works it, adjust hours or copy it. Nothing changes
        until you save.
      </Message>
      <div className="schedule-layout">
        <WeekCalendar days={days} today={today} toolbar={toolbar} />
        {selected && (
          <ShiftPanel
            key={`${selected.date} ${selected.preset}`}
            week={week}
            draft={draft}
            selection={selected}
            onChange={onChange}
            canCopy={canCopy}
          />
        )}
      </div>
    </>
  )
}
