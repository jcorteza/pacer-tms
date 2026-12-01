import type { ReactNode } from 'react'
import type { Reportee } from '../../api/types.ts'
import { fullName, type TeamView } from './grouping.ts'

export type Column = { heading: string; render: (person: Reportee) => ReactNode }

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
      '—'
    ),
}
const LOCATION: Column = { heading: 'Location', render: (person) => person.location }

export const COLUMNS: Record<TeamView, Column[]> = {
  warehouse: [EMPLOYEE, TITLE],
  operations: [EMPLOYEE, TITLE, EMAIL, PHONE, LOCATION],
}
