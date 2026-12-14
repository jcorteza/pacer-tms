/** The one list of user roles; schemas, validation and tests all import it from here. */
export const ROLES = [
  'Operations Management',
  'Warehouse Management',
  'Warehouse',
  'Dispatcher',
  'Customer Service',
  'Accounting Operations',
  'Accounting Management',
] as const;

export type Role = (typeof ROLES)[number];

/** The roles that manage people: they can list, create and edit users and change their roles. */
export const MANAGEMENT_ROLES: readonly Role[] = ['Operations Management', 'Warehouse Management', 'Accounting Management'];

/** The managers who see and edit warehouse schedules. */
export const SCHEDULE_ROLES: readonly Role[] = ['Operations Management', 'Warehouse Management'];

/** The roles that see the Clients page, and of those, the ones that may change clients. */
export const CLIENT_ROLES: readonly Role[] = [
  'Operations Management',
  'Customer Service',
  'Dispatcher',
  'Accounting Operations',
  'Accounting Management',
];
export const CLIENT_WRITERS: readonly Role[] = CLIENT_ROLES.filter((role) => role !== 'Dispatcher');

/** The roles that may add and change documents. Everyone may read them. */
export const DOCUMENT_WRITERS: readonly Role[] = [
  'Operations Management',
  'Warehouse Management',
  'Warehouse',
  'Dispatcher',
  'Customer Service',
];

/** The roles that add and change orders, the ones that may also read them (Accounting), and the ones that may set an estimated delivery. */
export const ORDER_ROLES: readonly Role[] = ['Operations Management', 'Dispatcher', 'Customer Service'];
export const ORDER_READERS: readonly Role[] = [...ORDER_ROLES, 'Accounting Operations', 'Accounting Management'];
export const ORDER_ESTIMATORS: readonly Role[] = ['Operations Management', 'Dispatcher'];

/** The roles that read invoices on Financials, the ones of them that write, and the one that sets the billing rules. */
export const FINANCIAL_READERS: readonly Role[] = ['Operations Management', 'Accounting Operations', 'Accounting Management'];
export const FINANCIAL_WRITERS: readonly Role[] = ['Accounting Operations', 'Accounting Management'];
export const BILLING_EDITORS: readonly Role[] = ['Accounting Management'];

/** The roles that plan shipments, assign their carriers and set their routes; Accounting links their carrier invoices. */
export const SHIPMENT_PLANNERS: readonly Role[] = ['Operations Management', 'Dispatcher'];
export const SHIPMENT_INVOICE_LINKERS: readonly Role[] = ['Accounting Operations', 'Accounting Management'];

/** The roles that see the Carriers page, and of those, the ones that may change carriers. */
export const CARRIER_ROLES: readonly Role[] = [
  'Operations Management',
  'Dispatcher',
  'Accounting Operations',
  'Accounting Management',
];
export const CARRIER_WRITERS: readonly Role[] = ['Operations Management', 'Dispatcher'];

/** The managers with a Team page. */
export const TEAM_ROLES: readonly Role[] = ['Operations Management', 'Warehouse Management'];
