import { Icon } from './Icon.tsx'

type Props<T extends string> = { label: string; options: readonly T[]; chosen: readonly T[]; onChange: (chosen: T[]) => void }

/** Buttons that each switch one of a set on or off. What's chosen keeps the order of `options`. */
export function ChipGroup<T extends string>({ label, options, chosen, onChange }: Props<T>) {
  const toggle = (option: T) => onChange(options.filter((o) => chosen.includes(o) !== (o === option)))

  return (
    <div className="chip-group" role="group" aria-label={label}>
      {options.map((option) => (
        <button key={option} type="button" className="chip-toggle" aria-pressed={chosen.includes(option)} onClick={() => toggle(option)}>
          {chosen.includes(option) && <Icon name="checkcircle" size={16} />}
          {option}
        </button>
      ))}
    </div>
  )
}
