import type { IconName } from './components/Icon.tsx'
import { CARRIER_ROLES, CLIENT_ROLES, FINANCIAL_READERS, hasAnyRole, MANAGEMENT_ROLES, ORDER_READERS, SCHEDULE_ROLES, TEAM_ROLES } from './auth/roles.ts'

export const COMPANY_NAME = 'Larkspur Freight'

export type NavItem = {
  path: string
  label: string
  icon: IconName
  /** Only users holding one of these roles see the item. Left out, everyone does. */
  roles?: readonly string[]
  /** The alerts count that puts a dot on this item. */
  alert?: 'financials' | 'shipments' | 'orders'
}

/** The nav bar, in order. The app opens on the first entry the user can see. */
export const NAV_ITEMS: NavItem[] = [
  { path: '/financials', label: 'Financials', icon: 'financials', roles: FINANCIAL_READERS, alert: 'financials' },
  { path: '/shipments', label: 'Shipments', icon: 'shipments', alert: 'shipments' },
  { path: '/orders', label: 'Orders', icon: 'orders', roles: ORDER_READERS, alert: 'orders' },
  { path: '/documents', label: 'Documents', icon: 'documents' },
  { path: '/schedule', label: 'Schedule', icon: 'schedule', roles: SCHEDULE_ROLES },
  { path: '/team', label: 'Team', icon: 'team', roles: TEAM_ROLES },
  { path: '/clients', label: 'Clients', icon: 'clients', roles: CLIENT_ROLES },
  { path: '/carriers', label: 'Carriers', icon: 'carriers', roles: CARRIER_ROLES },
  { path: '/configuration', label: 'Configuration', icon: 'configuration', roles: MANAGEMENT_ROLES },
  { path: '/settings', label: 'Account settings', icon: 'account' },
]

/** The entries a user may see: those open to everyone, and those for one of their roles. */
export const navItemsFor = (user: { roles: string[] }) => NAV_ITEMS.filter(({ roles }) => !roles || hasAnyRole(user, roles))
