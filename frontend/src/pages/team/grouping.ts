import type { Reportee } from '../../api/types.ts'
import { hasAnyRole, MANAGEMENT_ROLES } from '../../auth/roles.ts'

export type TeamView = 'warehouse' | 'operations'

/** Warehouse staff who manage nobody. Everyone else, other managers included, belongs to Operations. */
const isRegularWarehouse = (person: Reportee) => person.roles.includes('Warehouse') && !hasAnyRole(person, MANAGEMENT_ROLES)

/** Splits reportees between the two views, for someone who manages both. */
export const groupByView = (reportees: Reportee[]): Record<TeamView, Reportee[]> => ({
  warehouse: reportees.filter(isRegularWarehouse),
  operations: reportees.filter((person) => !isRegularWarehouse(person)),
})

export const fullName = ({ firstName, lastName }: Pick<Reportee, 'firstName' | 'lastName'>) => `${firstName} ${lastName}`

/** Whether the person's name or title contains `text`, ignoring case. */
export const matchesSearch = (person: Reportee, text: string) =>
  [fullName(person), person.title].some((value) => value.toLowerCase().includes(text.trim().toLowerCase()))
