import { useState } from 'react'
import type { Reportee } from '../../api/types.ts'
import { Icon } from '../../components/Icon.tsx'
import { SearchField } from '../../components/SearchField.tsx'
import { ToggleButtonGroup, type ToggleOption } from '../../components/ToggleButtonGroup.tsx'
import { COLUMNS } from './columns.tsx'
import { matchesSearch, type TeamView } from './grouping.ts'

const ALL = 'all'

/** "All", then each location in alphabetical order, with how many people are at each. */
function locationOptions(reportees: Reportee[]): ToggleOption[] {
  const locations = [...new Set(reportees.map((person) => person.location))].sort()
  return [
    { value: ALL, label: 'All', count: reportees.length },
    ...locations.map((location) => ({
      value: location,
      label: location,
      count: reportees.filter((person) => person.location === location).length,
    })),
  ]
}

function EmptyTeam() {
  return (
    <div className="empty-state">
      <span className="empty-state-icon">
        <Icon name="team" size={32} />
      </span>
      <h2>No one reports to you yet</h2>
      <p>When employees are assigned to you, they'll show up here with their status and overtime.</p>
    </div>
  )
}

/**
 * One view's reportees as a table, with a search box and, for Operations, a location filter.
 * Give it a `key` per view so each view starts unfiltered.
 */
export function ReporteeList({ view, reportees }: { view: TeamView; reportees: Reportee[] }) {
  const [search, setSearch] = useState('')
  const [location, setLocation] = useState(ALL)

  const columns = COLUMNS[view]
  const shown = reportees.filter((person) => (location === ALL || person.location === location) && matchesSearch(person, search))
  const isEmpty = reportees.length === 0

  return (
    <section className="card table-card" aria-label="Reportees">
      {!isEmpty && (
        <div className="toolbar">
          <SearchField label="Search team" placeholder="Search name or title" value={search} onChange={setSearch} />
          {view === 'operations' && (
            <ToggleButtonGroup label="Filter by location" options={locationOptions(reportees)} value={location} onChange={setLocation} />
          )}
        </div>
      )}
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              {columns.map(({ heading }) => (
                <th key={heading}>{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((person) => (
              <tr key={person.id}>
                {columns.map(({ heading, render }) => (
                  <td key={heading}>{render(person)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {isEmpty && <EmptyTeam />}
      {!isEmpty && shown.length === 0 && <div className="empty">No one matches this search and filter.</div>}
    </section>
  )
}
