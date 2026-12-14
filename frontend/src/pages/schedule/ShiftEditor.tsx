import { useId, useState } from 'react'
import { useAuth } from '../../auth/useAuth.ts'
import { SelectField, TextField } from '../../components/fields.tsx'
import { Icon } from '../../components/Icon.tsx'
import { Message } from '../../components/Message.tsx'
import { dayName } from './dates.ts'
import {
  adjustShift,
  type Draft,
  type DraftShift,
  hoursOf,
  isDirty,
  isShiftAdjusted,
  MAX_HOURS,
  removeShift,
  resetShift,
  setReason,
} from './draft.ts'
import { hoursLabel } from './labels.ts'
import { presetOf } from './presets.ts'

/** Every half hour of the day, plus the current value if it falls between. */
function timeOptions(current: string) {
  const times = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`)
  return [...new Set([...times, current])].sort().map((time) => ({ value: time, label: time }))
}

type Props = {
  draft: Draft
  shift: DraftShift
  workerName: string
  onChange: (draft: Draft) => void
  removeLabel: string
  /** False where the hours can't change, e.g. on a sick day. */
  canAdjust: boolean
  /** A past shift: nothing about it can change, not even removing it. */
  readOnly?: boolean
  problem?: string
}

/** One shift in an edit panel: its hours, and adjusting, resetting or removing it. */
export function ShiftEditor({ draft, shift, workerName, onChange, removeLabel, canAdjust, readOnly, problem }: Props) {
  const { session } = useAuth()
  const [open, setOpen] = useState(false)
  const nameId = useId()
  const preset = presetOf(shift.preset)
  const adjusted = isShiftAdjusted(shift)
  const hours = hoursOf(draft, shift)
  const showForm = canAdjust && (open || problem !== undefined)
  const before = shift.original ?? preset
  const actor = `${session!.user.firstName} ${session!.user.lastName.charAt(0)}.`

  return (
    <div className="shift-item" role="group" aria-labelledby={nameId}>
      {/* Remove stays in the corner, whatever the other buttons do. */}
      {!readOnly && (
        <button
          type="button"
          className="icon-btn shift-remove"
          aria-label={removeLabel}
          onClick={() => onChange(removeShift(draft, shift.key))}
        >
          <Icon name="close" size={18} />
        </button>
      )}
      <div className="shift-heading">
        <span className="strong" id={nameId}>
          {preset.name}
          {adjusted && ', adjusted'}
        </span>
        <span className="caption block">
          {shift.from}–{shift.to} · {hoursLabel(hours)}
        </span>
      </div>
      <div className="item-actions">
        {canAdjust && !showForm && (
          <button type="button" className="btn-secondary" onClick={() => setOpen(true)}>
            Adjust hours
          </button>
        )}
        {showForm && adjusted && (
          <button
            type="button"
            className="btn-secondary"
            onClick={() => {
              setOpen(true)
              onChange(resetShift(draft, shift.key))
            }}
          >
            Reset to preset
          </button>
        )}
      </div>
      {showForm && (
        <>
          <div className="row">
            <SelectField
              label="Start"
              options={timeOptions(shift.from)}
              value={shift.from}
              onChange={(from) => onChange(adjustShift(draft, shift.key, from, shift.to))}
            />
            <SelectField
              label="End"
              options={timeOptions(shift.to)}
              value={shift.to}
              onChange={(to) => onChange(adjustShift(draft, shift.key, shift.from, to))}
              hint={shift.to <= shift.from ? 'Ends the next day.' : undefined}
            />
          </div>
          {adjusted && isDirty(shift) && (
            <TextField label="Reason" value={shift.reason} onChange={(reason) => onChange(setReason(draft, shift.key, reason))} />
          )}
          {hours > MAX_HOURS && isDirty(shift) && (
            <label className="check">
              <input
                type="checkbox"
                checked={shift.allowLong}
                onChange={(event) => onChange(setReason(draft, shift.key, shift.reason, event.target.checked))}
              />
              Allow longer than {MAX_HOURS}h
            </label>
          )}
          {problem && (
            <Message tone="warning" plain>
              {problem}
            </Message>
          )}
          {adjusted && isDirty(shift) && (
            <div className="audit-preview">
              <div className="strong">Audit log entry on save</div>
              <div>
                {actor} adjusted {preset.name} on {dayName(shift.date)} from {before.from}–{before.to} to {shift.from}–{shift.to} for{' '}
                {workerName}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
