import { useSearchParams } from 'react-router'
import type { ScheduleWarehouse, ScheduleWeek } from '../api/types.ts'
import { hasAnyRole, SCHEDULE_ROLES } from '../auth/roles.ts'
import { useAuth } from '../auth/useAuth.ts'
import { SelectField } from '../components/fields.tsx'
import { Icon } from '../components/Icon.tsx'
import { Message } from '../components/Message.tsx'
import { NoAccess } from '../components/NoAccess.tsx'
import { addDays, isDate, todayIn, weekDates, weekLabel, weekStartOf } from './schedule/dates.ts'
import { EmployeeWeek } from './schedule/EmployeeWeek.tsx'
import { weekNeeds } from './schedule/presets.ts'
import { ScheduleEditor } from './schedule/ScheduleEditor.tsx'
import { TeamWeek } from './schedule/TeamWeek.tsx'
import { useScheduleWarehouses, useScheduleWeek } from './schedule/useSchedule.ts'

/** Warehouse schedules by week, for the managers who run them. */
export function SchedulePage() {
  const { session } = useAuth()

  if (!hasAnyRole(session!.user, SCHEDULE_ROLES)) return <NoAccess title="Schedule" />
  return <Schedule />
}


/** "Reno · 5 employees", saying so when nothing at all is scheduled. */
function teamCaption(warehouse: ScheduleWarehouse, { staff, shifts, weekStart }: ScheduleWeek) {
  const people = `${warehouse.name} · ${staff.length} ${staff.length === 1 ? 'employee' : 'employees'}`
  return shifts.length > 0 ? people : `${people} · Not scheduled · ${weekNeeds(weekStart).total} shifts to fill`
}

const LoadFailed = () => <Message tone="alert">Could not load the schedule. Refresh the page to try again.</Message>

/** Its own component so nothing is requested for users who can't see it. */
function Schedule() {
  const { warehouses, failed } = useScheduleWarehouses()

  if (warehouses?.length) return <WarehouseSchedule warehouses={warehouses} />
  return (
    <>
      <h1 className="page-title">Schedule</h1>
      {failed && <LoadFailed />}
      {warehouses && (
        <section className="card empty-state">
          <span className="empty-state-icon">
            <Icon name="schedule" size={32} />
          </span>
          <h2>No warehouses are assigned to you</h2>
          <p>When you're made a warehouse's manager, its schedule will show up here.</p>
        </section>
      )}
    </>
  )
}

/** The chosen warehouse, week and employee all live in the address, so a view can be linked to. */
function WarehouseSchedule({ warehouses }: { warehouses: ScheduleWarehouse[] }) {
  const [params, setParams] = useSearchParams()
  const warehouse = warehouses.find((w) => String(w.id) === params.get('warehouse')) ?? warehouses[0]
  const today = todayIn(warehouse.timezone, new Date())
  const requested = params.get('week')
  const weekStart = weekStartOf(isDate(requested) ? requested : today)
  const { data, failed, replace } = useScheduleWeek(warehouse.id, weekStart)
  const person = data?.staff.find((p) => p.id === params.get('employee'))

  const withParams = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key)
      else next.set(key, value)
    }
    return next
  }
  const go = (changes: Record<string, string | null>) => setParams(withParams(changes))
  const pick = (userId: string) => go({ employee: userId })
  // Nothing in a past week can change; it can only be reviewed and copied from.
  const reviewOnly = weekDates(weekStart).every((date) => date < today)

  if (data && params.get('edit')) {
    return (
      <ScheduleEditor
        week={data}
        person={person}
        today={today}
        copyLast={params.get('edit') === 'copy' && !reviewOnly}
        onCancel={() => go({ edit: null })}
        onSaved={(next) => {
          replace(next)
          go({ edit: null })
        }}
      />
    )
  }

  const toolbar = (
    <>
      <div className="week-picker">
        <button
          type="button"
          className="icon-btn previous"
          aria-label="Previous week"
          onClick={() => go({ week: addDays(weekStart, -7) })}
        >
          <Icon name="chevron" size={18} />
        </button>
        <span className="strong num">{weekLabel(weekStart)}</span>
        <button type="button" className="icon-btn next" aria-label="Next week" onClick={() => go({ week: addDays(weekStart, 7) })}>
          <Icon name="chevron" size={18} />
        </button>
      </div>
      {data && (
        <span className="toolbar-actions">
          {!reviewOnly && (
            <button type="button" className="btn-secondary" onClick={() => go({ edit: 'copy' })}>
              Copy last week
            </button>
          )}
          <button type="button" className="btn" onClick={() => go({ edit: '1' })}>
            {reviewOnly ? 'Review week' : 'Edit week'}
          </button>
        </span>
      )}
    </>
  )

  return (
    <>
      <div className="page-header page-header-split">
        <div>
          <h1 className="page-title">Schedule</h1>
          {data && (
            <div className="caption">
              {person ? `${warehouse.name} · Showing ${person.firstName} ${person.lastName} only` : teamCaption(warehouse, data)}
            </div>
          )}
        </div>
        <div className="schedule-controls">
          {warehouses.length > 1 && (
            <SelectField
              label="Warehouse"
              options={warehouses.map((w) => ({ value: String(w.id), label: w.name }))}
              value={String(warehouse.id)}
              onChange={(id) => go({ warehouse: id, employee: null })}
            />
          )}
        </div>
      </div>
      {failed && <LoadFailed />}
      {/* Without a week to show, the controls still need somewhere to be. */}
      {!data && <div className="card calendar-toolbar-alone">{toolbar}</div>}
      {data &&
        (person ? (
          <EmployeeWeek
            week={data}
            person={person}
            today={today}
            onPick={pick}
            toolbar={toolbar}
            teamView={{ search: withParams({ employee: null }).toString() }}
          />
        ) : (
          <TeamWeek
            week={data}
            today={today}
            onPick={pick}
            toolbar={toolbar}
            employeeView={(userId) => ({ search: withParams({ employee: userId }).toString() })}
          />
        ))}
    </>
  )
}
