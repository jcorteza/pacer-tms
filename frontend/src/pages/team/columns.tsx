import type { ReactNode } from 'react'
import { Link } from 'react-router'
import type { Reportee } from '../../api/types.ts'
import { Icon } from '../../components/Icon.tsx'
import { hoursLabel, STATUS_LABELS } from '../schedule/labels.ts'
import { fullName, type TeamView } from './grouping.ts'
import { STATUS_STYLES } from './status.ts'
import type { PersonWeek } from './teamWeek.ts'

/** `week` is null for anyone not on a schedule, and while schedules load. */
export type Column = { heading: string; render: (person: Reportee, week: PersonWeek | null) => ReactNode }

const initials = ({ firstName, lastName }: Reportee) => `${firstName.charAt(0)}${lastName.charAt(0)}`

const EMPLOYEE: Column = {
  heading: 'Employee',
  render: (person) => (
    <span className="person">
      <span className="avatar" aria-hidden="true">
        {initials(person)}
      </span>
      <span className="strong">{fullName(person)}</span>
    </span>
  ),
}
const TITLE: Column = { heading: 'Title', render: (person) => person.title }
const EMAIL: Column = { heading: 'Email', render: (person) => <a className="table-link" href={`mailto:${person.email}`}>{person.email}</a> }
const PHONE: Column = {
  heading: 'Phone',
  render: ({ phone }) =>
    phone ? (
      <a className="table-link num" href={`tel:${phone.replace(/\D/g, '')}`}>
        {phone}
      </a>
    ) : (
      'No phone'
    ),
}
const LOCATION: Column = { heading: 'Location', render: (person) => person.location }

const STATUS: Column = {
  heading: 'Status',
  render: (_person, week) => {
    if (!week) return 'No status'
    const { icon, pill } = STATUS_STYLES[week.status]
    return (
      <span className="status-cell">
        <span className={`pill ${pill}`}>
          <Icon name={icon} size={16} />
          {STATUS_LABELS[week.status]}
        </span>
        {week.datesOut && <span className="caption num">{week.datesOut}</span>}
      </span>
    )
  },
}
const OVERTIME: Column = {
  heading: 'Overtime',
  render: (_person, week) => {
    if (!week) return 'Not available'
    if (!week.overtime) return 'None'
    const hours = Number(week.overtime.toFixed(2))
    return (
      <Link
        className="pill pill-warning pill-link"
        to={{ pathname: '/schedule', search: week.scheduleSearch }}
        aria-label={`${hours} hours of overtime scheduled this week. Open schedule`}
      >
        <Icon name="alert" size={16} />
        <span className="num">+{hoursLabel(week.overtime)}</span>
      </Link>
    )
  },
}

export const COLUMNS: Record<TeamView, Column[]> = {
  warehouse: [EMPLOYEE, TITLE, STATUS, OVERTIME],
  operations: [EMPLOYEE, TITLE, EMAIL, PHONE, LOCATION],
}
