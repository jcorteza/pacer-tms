import { useState } from 'react'
import { dayName } from './dates.ts'

type Props = {
  /** The days on offer; null while they're still loading. */
  targets: string[] | null
  isLocked?: (date: string) => boolean
  buttonLabel: string
  hint: string
  onCopy: (dates: string[]) => void
}

/** Tick days ahead, then copy to them. */
export function CopyDaysPicker({ targets, isLocked, buttonLabel, hint, onCopy }: Props) {
  const [picked, setPicked] = useState<string[]>([])

  if (!targets) return <div className="panel-section caption">Loading the days to copy to…</div>

  return (
    <div className="panel-section">
      <fieldset className="day-picks">
        <legend>Copy to other days</legend>
        {targets.map((date) => (
          <label key={date} className="check">
            <input
              type="checkbox"
              checked={picked.includes(date)}
              disabled={isLocked?.(date)}
              onChange={() => setPicked((p) => (p.includes(date) ? p.filter((d) => d !== date) : [...p, date]))}
            />
            {dayName(date)}
          </label>
        ))}
      </fieldset>
      <div className="caption">{hint}</div>
      <button
        type="button"
        className="btn-secondary"
        disabled={picked.length === 0}
        onClick={() => {
          onCopy(picked)
          setPicked([])
        }}
      >
        {buttonLabel}
      </button>
    </div>
  )
}
