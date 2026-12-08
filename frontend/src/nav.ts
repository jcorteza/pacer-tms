import type { IconName } from './components/Icon.tsx'
import { CARRIER_ROLES, CLIENT_ROLES, ORDER_READERS, MANAGEMENT_ROLES, SCHEDULE_ROLES, TEAM_ROLES } from './auth/roles.ts'

export const COMPANY_NAME = 'Larkspur Freight'

export type NavItem = {
  path: string
  label: string
  icon: IconName
  /** Only users holding one of these roles see the item. Left out, everyone does. */
  roles?: readonly string[]
}

/** The nav bar, in order. The first entry is also where the app opens, so it must be open to everyone. */
export const NAV_ITEMS: NavItem[] = [
  { path: '/shipments', label: 'Shipments', icon: 'shipments' },
  { path: '/orders', label: 'Orders', icon: 'orders', roles: ORDER_READERS },
  { path: '/documents', label: 'Documents', icon: 'documents' },
  { path: '/schedule', label: 'Schedule', icon: 'schedule', roles: SCHEDULE_ROLES },
  { path: '/team', label: 'Team', icon: 'team', roles: TEAM_ROLES },
  { path: '/clients', label: 'Clients', icon: 'clients', roles: CLIENT_ROLES },
  { path: '/carriers', label: 'Carriers', icon: 'carriers', roles: CARRIER_ROLES },
  { path: '/configuration', label: 'Configuration', icon: 'configuration', roles: MANAGEMENT_ROLES },
  { path: '/settings', label: 'Account settings', icon: 'account' },
]
