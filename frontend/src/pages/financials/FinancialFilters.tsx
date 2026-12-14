import { ClearableField } from '../../components/ClearableField.tsx'
import { ToggleButtonGroup } from '../../components/ToggleButtonGroup.tsx'
import type { Filters } from './filters.ts'
import { DIRECTIONS } from './labels.ts'

type Props = { filters: Filters; onChange: (filters: Filters) => void }

/** Which invoices to list: both directions or one, and any company by a word of its name. */
export function FinancialFilters({ filters, onChange }: Props) {
  return (
    <div className="filters-left">
      <div className="field">
        <span className="label">Direction</span>
        <ToggleButtonGroup label="Direction" options={DIRECTIONS} value={filters.direction} onChange={(direction) => onChange({ ...filters, direction })} />
      </div>
      <ClearableField label="Company name" clearLabel="Clear company name" value={filters.company} onChange={(company) => onChange({ ...filters, company })} />
    </div>
  )
}
