import { TextField } from '../../components/fields.tsx'
import { dateLabel, dueLabel } from '../../components/format.ts'
import { ToggleButtonGroup } from '../../components/ToggleButtonGroup.tsx'
import { dateOf, type Extension, newDeadlineOf } from './deadline.ts'

const PRESETS = [
  { value: '7', label: '7 days' },
  { value: '14', label: '14 days' },
  { value: '30', label: '30 days' },
  { value: 'custom', label: 'Custom' },
]

type Props = { deadline: string; canWrite: boolean; extension: Extension; error?: string; onChange: (extension: Extension) => void }

/** When the invoice falls due, and for Accounting a way to extend it by a week, two weeks, a month or to a date. */
export function DeadlineSection({ deadline, canWrite, extension, error, onChange }: Props) {
  return (
    <section className="modal-section" aria-label="Deadline">
      <h3>Deadline</h3>
      <div>
        <strong>{dateLabel(deadline)}</strong>
        <div className="caption">{dueLabel(deadline)}</div>
      </div>
      {canWrite && (
        <div className="extend-row">
          <div className="field">
            <span className="label">Extend by</span>
            <ToggleButtonGroup
              label="Extend by"
              options={PRESETS}
              value={extension.choice}
              onChange={(choice) => {
                const next = choice as Extension['choice']
                onChange({ choice: next, date: next === 'custom' ? '' : dateOf(newDeadlineOf(deadline, { choice: next, date: '' })) })
              }}
            />
          </div>
          <div className="field date-field">
            <TextField label="New deadline" type="date" value={extension.date} error={error} onChange={(date) => onChange({ choice: 'custom', date })} />
          </div>
        </div>
      )}
    </section>
  )
}
