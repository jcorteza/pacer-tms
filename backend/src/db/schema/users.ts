import { sql } from 'drizzle-orm';
import { type AnyPgColumn, boolean, check, integer, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import type { Role } from '../../users/roles.js';
import { timestamptz, uuidId } from './columns.js';
import { warehouseCodes } from './warehouses.js';

export const users = pgTable(
  'users',
  {
    id: uuidId(),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    email: text('email').notNull().unique(),
    title: text('title').notNull(),
    phone: text('phone'),
    /**
     * The warehouse they work at; empty means the corporate office. Assignment belongs to a third-party platform,
     * so Pacer has no way to set or change it (that platform would unschedule someone before moving them).
     */
    warehouseId: integer('warehouse_id').references((): AnyPgColumn => warehouseCodes.id),
    /** Who this person reports to; their reportees stay, unassigned, if that manager is deleted. */
    managerId: uuid('manager_id').references((): AnyPgColumn => users.id, { onDelete: 'set null' }),
    passwordHash: text('password_hash').notNull(),
    roles: text('roles').$type<Role>().array().notNull(),
    settings: jsonb('settings').$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [
    check('users_has_role', sql`cardinality(${t.roles}) >= 1`),
    check('users_not_own_manager', sql`${t.managerId} <> ${t.id}`),
  ],
);

/** Login and demo sessions. A demo session belongs to a user created just for it (is_demo_user). */
export const sessions = pgTable('sessions', {
  id: uuidId(),
  expiresAt: timestamptz('expires_at')
    .notNull()
    .default(sql`now() + interval '12 hours'`),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  isDemoUser: boolean('is_demo_user').notNull().default(false),
});
