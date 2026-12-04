import { useCallback, useState } from 'react'
import { ApiError } from '../../api/client.ts'
import { saveScheduleWeek } from '../../api/schedule.ts'
import type { ScheduleWeek, StaffMember } from '../../api/types.ts'
import { useAuth } from '../../auth/useAuth.ts'
import { Message } from '../../components/Message.tsx'
import { Modal } from '../../components/Modal.tsx'
import { fullName } from '../team/grouping.ts'
import { weekDates, weekLabel } from './dates.ts'
import { addWeeks, changeCount, changesOf, draftProblems, newDraft } from './draft.ts'
import { EmployeeEditor } from './EmployeeEditor.tsx'
import { TeamEditor } from './TeamEditor.tsx'
import { useLeaveGuard } from './useLeaveGuard.ts'
import { useReachableWeeks } from './useReachableWeeks.ts'

type Props = {
  week: ScheduleWeek
  /** Left out, the whole team is edited. */
  person?: StaffMember
  today: string
  onCancel: () => void
  onSaved: (week: ScheduleWeek) => void
}

type Failure = { message: string; details?: string[] }

/** The server's explanation of a refused save, or a plain apology when there is none. */
function failureOf(error: unknown): Failure {
  const explained = error instanceof ApiError && error.status > 0 && error.status < 500
  return explained ? { message: error.message, details: error.details } : { message: 'Could not save. Try again.' }
}

/** Edit mode (or, for a past week, review mode): holds the draft until it's saved or cancelled. */
export function ScheduleEditor({ week, person, today, onCancel, onSaved }: Props) {
  const { api } = useAuth()
  const [draft, setDraft] = useState(() => newDraft(week, today))
  const [saving, setSaving] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const addToDraft = useCallback((weeks: ScheduleWeek[]) => setDraft((current) => addWeeks(current, weeks)), [])
  const others = useReachableWeeks(week.warehouse.id, week.weekStart, today, addToDraft)

  const count = changeCount(draft)
  const { blocker, release } = useLeaveGuard(count > 0)
  const blocked = Object.keys(draftProblems(draft)).length > 0
  const changeText = count === 0 ? 'No unsaved changes' : `${count} unsaved ${count === 1 ? 'change' : 'changes'}`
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
  const editorProps = { week, draft, today, onChange: setDraft, toolbar, canCopy: others.loaded }

  return (
    <>
      <div>
        <h1 className="page-title">{person ? `${mode} ${person.firstName}'s schedule` : `${mode} schedule`}</h1>
        <div className="caption">
          {week.warehouse.name} · Week of {weekLabel(week.weekStart)} · {person ? `${fullName(person)} only` : 'Whole team'} ·{' '}
          {changeText}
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
