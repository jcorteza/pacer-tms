import { and, arrayContains, arrayOverlaps, not } from 'drizzle-orm';
import { users } from '../db/schema.js';
import { MANAGEMENT_ROLES } from '../users/roles.js';

/** Warehouse workers who manage nobody: the people who appear on a schedule. */
export const isRegularWarehouse = and(arrayContains(users.roles, ['Warehouse']), not(arrayOverlaps(users.roles, [...MANAGEMENT_ROLES])))!;
