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

/** The managers with a Team page. */
export const TEAM_ROLES: readonly Role[] = ['Operations Management', 'Warehouse Management'];
