import { Icon } from './Icon.tsx'

type Props = { label: string; placeholder: string; value: string; onChange: (value: string) => void }

/** An in-page search box, for the top of a table card. */
export function SearchField({ label, placeholder, value, onChange }: Props) {
  return (
    <label className="search">
      <Icon name="search" size={18} />
      <input type="search" aria-label={label} placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  )
}
