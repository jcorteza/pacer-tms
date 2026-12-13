/** The roles that manage people and may open the Configuration page. */
export const MANAGEMENT_ROLES = ['Operations Management', 'Warehouse Management', 'Accounting Management'] as const

/** The roles that see the Configuration sections (sites, buildings, item locations). */
export const CONFIGURATION_ROLES = ['Operations Management', 'Warehouse Management'] as const

/** The managers who see and edit warehouse schedules. */
export const SCHEDULE_ROLES = ['Operations Management', 'Warehouse Management'] as const

/** The roles that see the Clients page, and of those, the ones that may change clients. */
export const CLIENT_ROLES = [
  'Operations Management',
  'Customer Service',
  'Dispatcher',
  'Accounting Operations',
  'Accounting Management',
] as const
export const CLIENT_WRITERS = CLIENT_ROLES.filter((role) => role !== 'Dispatcher')

/** The roles that may add and change documents. Every role may read them. */
export const DOCUMENT_WRITERS = ['Operations Management', 'Warehouse Management', 'Warehouse', 'Dispatcher', 'Customer Service'] as const

/** The roles that see and add orders, and the ones that may set an order's estimated delivery. */
export const ORDER_ROLES = ['Operations Management', 'Dispatcher', 'Customer Service'] as const
/** Accounting may read orders, so it sees the page but can't add or change them. */
export const ORDER_READERS = [...ORDER_ROLES, 'Accounting Operations', 'Accounting Management'] as const
/** Who reads invoices on Financials, which of them change them, and who sets the billing rules. */
export const FINANCIAL_READERS = ['Operations Management', 'Accounting Operations', 'Accounting Management'] as const
export const FINANCIAL_WRITERS = ['Accounting Operations', 'Accounting Management'] as const
export const BILLING_EDITORS = ['Accounting Management'] as const
/** Who sees the billing rules on Configuration. */
export const BILLING_VIEWERS = ['Operations Management', 'Accounting Management'] as const

/** Who plans shipments, assigns their carriers and sets their routes; accounting links their carrier invoices. */
export const SHIPMENT_PLANNERS = ['Operations Management', 'Dispatcher'] as const
export const SHIPMENT_INVOICE_LINKERS = ['Accounting Operations', 'Accounting Management'] as const
export const ORDER_ESTIMATORS = ['Operations Management', 'Dispatcher'] as const

/** The roles that see the Carriers page, and of those, the ones that may change carriers. */
export const CARRIER_ROLES = ['Operations Management', 'Dispatcher', 'Accounting Operations', 'Accounting Management'] as const
export const CARRIER_WRITERS = ['Operations Management', 'Dispatcher'] as const

/** The managers with a Team page. */
export const TEAM_ROLES = ['Warehouse Management', 'Operations Management'] as const

export const hasAnyRole = (user: { roles: string[] }, allowed: readonly string[]) =>
  user.roles.some((role) => allowed.includes(role))
