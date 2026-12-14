import { useCallback, useState } from 'react'
import { ApiError } from '../../api/client.ts'
import { saveScheduleWeek } from '../../api/schedule.ts'
import type { ScheduleWeek, StaffMember } from '../../api/types.ts'
import { useAuth } from '../../auth/useAuth.ts'
import { Message } from '../../components/Message.tsx'
import { Modal } from '../../components/Modal.tsx'
import { fullName } from '../team/grouping.ts'
import { copyLastWeek, undecided } from './copyWeek.ts'
import { addDays, dayName, rangeLabel, weekDates, weekLabel } from './dates.ts'
import { addWeeks, changeCount, changesOf, draftProblems, newDraft, type WeekCopy } from './draft.ts'
import { EmployeeEditor } from './EmployeeEditor.tsx'
import { ReviewPanel } from './ReviewPanel.tsx'
import { TeamEditor } from './TeamEditor.tsx'
import { useLeaveGuard } from './useLeaveGuard.ts'
import { useReachableWeeks } from './useReachableWeeks.ts'

type Props = {
  week: ScheduleWeek
  /** Left out, the whole team is edited. */
  person?: StaffMember
  today: string
  /** Start by copying last week into the draft. */
  copyLast: boolean
  onCancel: () => void
  onSaved: (week: ScheduleWeek) => void
}

type Failure = { message: string; details?: string[] }

/** The server's explanation of a refused save, or a plain apology when there is none. */
function failureOf(error: unknown): Failure {
  const explained = error instanceof ApiError && error.status > 0 && error.status < 500
  return explained ? { message: error.message, details: error.details } : { message: 'Could not save. Try again.' }
}

function copiedText({ nothing, unchanged, timeOffSkipped, from, to }: WeekCopy) {
  if (nothing) return 'Nothing to copy from last week.'
  if (!unchanged) return `Copied shifts from ${rangeLabel(from.first, from.last)} to ${rangeLabel(to.first, to.last)}.`
  return timeOffSkipped.length > 0 ? 'No shifts were copied. Time off days:' : 'No shifts were copied. This week already matches last week.'
}

/** What copying last week did, and which days it left alone for time off. */
function CopySummary({ copy, staff, nothingToSave }: { copy: WeekCopy; staff: StaffMember[]; nothingToSave: boolean }) {
  const nameOf = (userId: string) => fullName(staff.find((p) => p.id === userId)!)

  const text = copiedText(copy)
  const copied = !copy.nothing && !copy.unchanged
  const days = copy.timeOffSkipped.length > 0 && (
    <ul className="failure-list">
      {copy.timeOffSkipped.map(({ userId, date }) => (
        <li key={`${userId} ${date}`}>
          {nameOf(userId)}, {dayName(date)}
        </li>
      ))}
    </ul>
  )

  // With nothing copied, the days left alone are the explanation, so they share one message.
  if (!copied) return <Message title={days ? text : undefined}>{days || text}</Message>
  return (
    <>
      {nothingToSave ? (
        <Message>No changes to save. The schedule matches what was already there.</Message>
      ) : (
        <Message tone="status">{text}</Message>
      )}
      {days && <Message title="Time off days were not copied:">{days}</Message>}
    </>
  )
}

/** Edit mode (or, for a past week, review mode): holds the draft until it's saved or cancelled. */
export function ScheduleEditor({ week, person, today, copyLast, onCancel, onSaved }: Props) {
  const { api } = useAuth()
  const [draft, setDraft] = useState(() => newDraft(week, today))
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [shiftCopy, setShiftCopy] = useState<{ what: string; dates: string[] } | null>(null)
  const personId = person?.id
  const addToDraft = useCallback(
    (weeks: ScheduleWeek[]) =>
      setDraft((current) => {
        const loaded = addWeeks(current, weeks)
        if (!copyLast || loaded.copy) return loaded
        return copyLastWeek(loaded, personId ? [personId] : week.staff.map((p) => p.id))
      }),
    [copyLast, personId, week.staff],
  )
  const source = copyLast ? addDays(week.weekStart, -7) : undefined
  const others = useReachableWeeks(week.warehouse.id, week.weekStart, today, addToDraft, source)

  const count = changeCount(draft)
  const { blocker, release } = useLeaveGuard(count > 0)
  const open = undecided(draft).length
  const blocked = Object.keys(draftProblems(draft)).length > 0 || open > 0
  const reviewing = weekDates(week.weekStart).every((date) => date < today)
  const mode = reviewing ? 'Review' : 'Edit'

  const cancel = () => {
    release()
    onCancel()
  }
  const save = async () => {
    setSaving(true)
    setFailure(null)
    try {
      const next = await saveScheduleWeek(api, week.warehouse.id, week.weekStart, changesOf(draft))
      release()
      onSaved(next)
    } catch (error) {
      setFailure(failureOf(error))
      setSaving(false)
    }
  }

  const toolbar = (
    <>
      <span className="strong num">{weekLabel(week.weekStart)}</span>
      <span className="toolbar-actions">
        <button type="button" className="btn-secondary" onClick={cancel}>
          Cancel
        </button>
        <button type="button" className="btn" disabled={saving || blocked || count === 0} onClick={() => void save()}>
          Save changes
        </button>
      </span>
    </>
  )
  const review = draft.copy && draft.copy.overwrites.length > 0 && (
    <ReviewPanel draft={draft} staff={week.staff} onChange={setDraft} />
  )
  const editorProps = { week, draft, today, onChange: setDraft, toolbar, review, canCopy: others.loaded, onCopied: (what: string, dates: string[]) => setShiftCopy({ what, dates }) }

  return (
    <>
      <div>
        <h1 className="page-title">{person ? `${mode} ${person.firstName}'s schedule` : `${mode} schedule`}</h1>
        <div className="caption">
          {week.warehouse.name} · Week of {weekLabel(week.weekStart)} · {person ? `${fullName(person)} only` : 'Whole team'}
        </div>
      </div>
      {failure &&
        (failure.details ? (
          <Message tone="alert" title="Nothing was saved.">
            <ul className="failure-list">
              {failure.details.map((detail) => (
                <li key={detail}>{detail}</li>
              ))}
            </ul>
          </Message>
        ) : (
          <Message tone="alert">{failure.message}</Message>
        ))}
      {others.failed && <Message tone="alert">Could not load the days that can be copied to.</Message>}
      {draft.copy && (
        // Every overwrite decided in favour of what was there leaves nothing different from what's saved.
        <CopySummary copy={draft.copy} staff={week.staff} nothingToSave={draft.copy.overwrites.length > 0 && open === 0 && count === 0} />
      )}
      {shiftCopy && (
        <Message tone={shiftCopy.dates.length > 0 ? 'status' : 'info'}>
          {shiftCopy.dates.length > 0
            ? `Copied ${shiftCopy.what} to ${shiftCopy.dates.map(dayName).join(', ')}.`
            : 'No shifts were copied.'}
        </Message>
      )}
      {open > 0 && (
        <Message tone="alert">
          {open} {open === 1 ? 'overwrite' : 'overwrites'} to review before saving.
        </Message>
      )}
      {person ? <EmployeeEditor {...editorProps} person={person} /> : <TeamEditor {...editorProps} />}
      {blocker.state === 'blocked' && (
        <Modal
          title="Discard unsaved changes?"
          submitLabel="Discard"
          cancelLabel="Keep editing"
          onSubmit={() => blocker.proceed()}
          onClose={() => blocker.reset()}
        >
          <p>Your changes to this schedule haven't been saved.</p>
        </Modal>
      )}
    </>
  )
}
