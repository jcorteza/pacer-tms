import { ClearableField } from '../../components/ClearableField.tsx'
import { SelectField } from '../../components/fields.tsx'
import { type Filters, withType } from './filters.ts'
import { TYPE_OPTIONS } from './labels.ts'

type Props = { filters: Filters; onChange: (filters: Filters) => void }

/** Any combination of type, ID and company name. */
export function DocumentFilters({ filters, onChange }: Props) {
  return (
    <div className="filters">
      <SelectField
        label="Document type"
        placeholder="All types"
        options={TYPE_OPTIONS}
        value={filters.type}
        onChange={(type) => onChange(withType(filters, type))}
      />
      <ClearableField
        label="Client or carrier name"
        clearLabel="Clear client or carrier name"
        value={filters.party}
        onChange={(party) => onChange({ ...filters, party })}
      />
      <ClearableField
        label="Document ID"
        clearLabel="Clear document ID"
        value={filters.id}
        onChange={(id) => onChange({ ...filters, id })}
      />
    </div>
  )
}
