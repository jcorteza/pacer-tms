import type { StaffMember } from '../../api/types.ts'
import { Icon } from '../../components/Icon.tsx'
import { fullName } from '../team/grouping.ts'
import { acceptAll, decide, undecided, undoAll } from './copyWeek.ts'
import { dayName } from './dates.ts'
import { type Draft, type DraftShift, isShiftAdjusted, type Overwrite } from './draft.ts'
import { presetOf } from './presets.ts'

const shiftText = (shift: DraftShift) =>
  `${presetOf(shift.preset).name}${isShiftAdjusted(shift) ? ', adjusted' : ''} ${shift.from}–${shift.to}`

function Shifts({ label, shifts }: { label: string; shifts: DraftShift[] }) {
  return (
    <div className="overwrite-row">
      <span className="caption">{label}</span>
      <div>
        {shifts.length === 0 && <div className="strong">Not scheduled</div>}
        {shifts.map((shift) => (
          <div key={shift.key} className="strong num">
            {shiftText(shift)}
          </div>
        ))}
      </div>
    </div>
  )
}

const listed = (shifts: DraftShift[]) => shifts.map(shiftText).join(' + ')

function outcome({ current, copied, decision }: Overwrite) {
  if (decision === 'keep') return `Kept ${listed(current)}`
  return copied.length > 0 ? `Overwritten with ${listed(copied)}` : `Removed ${listed(current)}`
}

type CardProps = { draft: Draft; overwrite: Overwrite; person: StaffMember; onChange: (draft: Draft) => void }

function OverwriteCard({ draft, overwrite, person, onChange }: CardProps) {
  const { key, date, current, copied, decision } = overwrite
  const name = `${fullName(person)}, ${dayName(date)}`
  const adjusted = current.filter(isShiftAdjusted)
  const choose = (next: Overwrite['decision']) => onChange(decide(draft, key, next))

  return (
    <div role="group" aria-label={name} className={`overwrite-card${decision === null ? ' pending' : ''}`}>
      <div className="staff-line">
        <h3>{fullName(person)}</h3>
        <span className="caption">{dayName(date)}</span>
      </div>
      {decision === null && (
        <>
          <Shifts label="Current" shifts={current} />
          <Shifts label="Copied" shifts={copied} />
        </>
      )}
      {decision === null && adjusted.map(
        (shift) =>
          shift.adjustReason && (
            <div key={shift.key} className="caption">
              Reason logged: {shift.adjustReason}
            </div>
          ),
      )}
      {decision === null ? (
        <>
          {adjusted.length > 0 && (
            <div className="caption">Accepting removes the adjusted hours. The removal is added to the audit log.</div>
          )}
          <div className="item-actions">
            <button type="button" className="btn-secondary" onClick={() => choose('keep')}>
              Keep current
            </button>
            <button type="button" className="btn" onClick={() => choose('accept')}>
              Accept overwrite
            </button>
          </div>
        </>
      ) : (
        <div className="overwrite-outcome">
          <Icon name="checkcircle" size={18} />
          <span className="strong num">{outcome(overwrite)}</span>
          <button type="button" className="btn-secondary" onClick={() => choose(null)}>
            Undo
          </button>
        </div>
      )}
    </div>
  )
}

type Props = { draft: Draft; staff: StaffMember[]; onChange: (draft: Draft) => void }

/** Each day copying last week would change, to accept or keep one at a time or all at once. */
export function ReviewPanel({ draft, staff, onChange }: Props) {
  const overwrites = draft.copy!.overwrites
  const open = undecided(draft).length

  return (
    <section className="card schedule-side" aria-label="Review overwrites">
      <div className="panel-section">
        <h2>Review overwrites</h2>
        <div className="caption">
          {open > 0 ? `${overwrites.length - open} of ${overwrites.length} reviewed` : `All ${overwrites.length} reviewed`}
        </div>
        {open > 0 ? (
          <button type="button" className="btn-secondary" onClick={() => onChange(acceptAll(draft))}>
            Accept all {open} {open === 1 ? 'overwrite' : 'overwrites'}
          </button>
        ) : (
          <button type="button" className="btn-secondary" onClick={() => onChange(undoAll(draft))}>
            Undo overwrites
          </button>
        )}
      </div>
      <div className="panel-section">
        {overwrites.map((overwrite) => (
          <OverwriteCard
            key={overwrite.key}
            draft={draft}
            overwrite={overwrite}
            person={staff.find((p) => p.id === overwrite.userId)!}
            onChange={onChange}
          />
        ))}
      </div>
    </section>
  )
}

/** Above a chosen shift or day while copying: back to the whole list. */
export function ReviewBar({ draft, onBack }: { draft: Draft; onBack: () => void }) {
  if (!draft.copy?.overwrites.length) return null
  const open = undecided(draft).length

  return (
    <button type="button" className={`review-bar${open > 0 ? ' pending' : ''}`} onClick={onBack}>
      <Icon name="chevron" size={18} />
      Review overwrites · {open > 0 ? `${open} left` : 'all reviewed'}
    </button>
  )
}

type OnShiftProps = Props & { title: string; overwrites: Overwrite[] }

/** The overwrites touching the chosen shift or day, decided in place. */
export function ChosenOverwrites({ title, overwrites, draft, staff, onChange }: OnShiftProps) {
  if (overwrites.length === 0) return null
  return (
    <div className="panel-section">
      <h3>{title}</h3>
      {overwrites.map((overwrite) => (
        <OverwriteCard
          key={overwrite.key}
          draft={draft}
          overwrite={overwrite}
          person={staff.find((p) => p.id === overwrite.userId)!}
          onChange={onChange}
        />
      ))}
    </div>
  )
}

export const OverwriteAbove = () => (
  <span className="pill pill-warning">
    <Icon name="alert" size={16} />
    Overwrite above
  </span>
)
