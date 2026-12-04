import { useState } from 'react'
import type { Reportee } from '../../api/types.ts'
import { Icon } from '../../components/Icon.tsx'
import { Message } from '../../components/Message.tsx'
import { SearchField } from '../../components/SearchField.tsx'
import { ToggleButtonGroup, type ToggleOption } from '../../components/ToggleButtonGroup.tsx'
import { COLUMNS } from './columns.tsx'
import { matchesSearch, type TeamView } from './grouping.ts'
import { STATUS_GROUPS, STATUS_STYLES } from './status.ts'
import { type PersonWeek, personWeek } from './teamWeek.ts'
import { useTeamWeeks } from './useTeamWeeks.ts'

const ALL = 'all'

const PLACES: { value: string; label: string; includes: (person: Reportee) => boolean }[] = [
  { value: 'corporate', label: 'Corporate', includes: (person) => person.warehouseId === null },
  { value: 'warehouse', label: 'Warehouse', includes: (person) => person.warehouseId !== null },
]

/** "All", then the corporate office and the warehouses, with how many people are at each. */
function locationOptions(reportees: Reportee[]): ToggleOption[] {
  return [
    { value: ALL, label: 'All', count: reportees.length },
    ...PLACES.map(({ value, label, includes }) => ({ value, label, count: reportees.filter(includes).length })),
  ]
}

/** "All", then each status group, with how many people are in each. Anyone without a status is only in "All". */
function statusOptions(reportees: Reportee[], weeks: Map<string, PersonWeek | null>): ToggleOption[] {
  const statuses = reportees.map((person) => weeks.get(person.id)?.status)
  return [
    { value: ALL, label: 'All', count: reportees.length },
    ...STATUS_GROUPS.map(({ value, label }) => ({
      value,
      label,
      count: statuses.filter((s) => s && STATUS_STYLES[s].group === value).length,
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
 * One view's reportees as a table, with a search box and a filter: status for the warehouse view,
 * location for Operations.
 * Give it a `key` per view so each view starts unfiltered.
 */
export function ReporteeList({ view, reportees }: { view: TeamView; reportees: Reportee[] }) {
  const [search, setSearch] = useState('')
  const [location, setLocation] = useState(ALL)
  const [status, setStatus] = useState(ALL)

  const isEmpty = reportees.length === 0
  const { weeks, failed } = useTeamWeeks(view === 'warehouse' && !isEmpty)
  const now = new Date()
  const byPerson = new Map(reportees.map((person) => [person.id, personWeek(person, weeks, now)]))

  const inStatus = (person: Reportee) => {
    const current = byPerson.get(person.id)?.status
    return status === ALL || (current !== undefined && STATUS_STYLES[current].group === status)
  }
  const atLocation = (person: Reportee) => location === ALL || PLACES.find((place) => place.value === location)!.includes(person)
  const columns = COLUMNS[view]
  const shown = reportees.filter(
    (person) => atLocation(person) && inStatus(person) && matchesSearch(person, search),
  )

  return (
    <>
      {failed && <Message tone="alert">Could not load statuses and overtime. Refresh the page to try again.</Message>}
      <section className="card table-card" aria-label="Reportees">
        {!isEmpty && (
          <div className="toolbar">
            <SearchField label="Search team" placeholder="Search name or title" value={search} onChange={setSearch} />
            {view === 'warehouse' && (
              <ToggleButtonGroup label="Filter by status" options={statusOptions(reportees, byPerson)} value={status} onChange={setStatus} />
            )}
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
                    <td key={heading}>{render(person, byPerson.get(person.id) ?? null)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {isEmpty && <EmptyTeam />}
        {!isEmpty && shown.length === 0 && <div className="empty">No one matches this search and filter.</div>}
      </section>
    </>
  )
}
