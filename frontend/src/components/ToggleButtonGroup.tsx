export type ToggleOption = { value: string; label: string; count?: number }

type Props = { label: string; options: ToggleOption[]; value: string; onChange: (value: string) => void }

/**
 * A group of buttons with one switched on, each showing how many it covers.
 * (The design system calls this component `SegmentedControl`.)
 */
export function ToggleButtonGroup({ label, options, value, onChange }: Props) {
  return (
    <div className="toggle-group" role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>
          {option.label}
          {option.count !== undefined && (
            <>
              {' '}
              <span className="toggle-count">{option.count}</span>
            </>
          )}
        </button>
      ))}
    </div>
  )
}
