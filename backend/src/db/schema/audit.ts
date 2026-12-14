import { pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { deletedAt, intId, timestamptz } from './columns.js';
import { users } from './users.js';

/** Append-only audit trail of who changed what, and when. */
export const statusChangeLog = pgTable('status_change_log', {
  id: intId(),
  deletedAt: deletedAt(),
  /** item, shipment, order, ... */
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id').notNull(),
  /** create, update, delete, ... */
  action: text('action').notNull(),
  description: text('description').notNull(),
  /** Why it was done, when whoever did it was asked to say. */
  reason: text('reason'),
  userId: uuid('user_id')
    .notNull()
    .references(() => users.id),
  at: timestamptz('at').notNull().defaultNow(),
});
