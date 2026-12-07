import { useId } from 'react'
import { Icon } from './Icon.tsx'

type Props = { label: string; clearLabel: string; value: string; onChange: (value: string) => void }

/** A labelled text box with an X at its end to empty it. */
export function ClearableField({ label, clearLabel, value, onChange }: Props) {
  const id = useId()
  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <div className="clearable">
        <input className="input" id={id} value={value} onChange={(event) => onChange(event.target.value)} />
        {value && (
          <button type="button" className="icon-btn" aria-label={clearLabel} onClick={() => onChange('')}>
            <Icon name="close" size={18} />
          </button>
        )}
      </div>
    </div>
  )
}
