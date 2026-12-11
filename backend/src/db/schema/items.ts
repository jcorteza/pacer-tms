import { check, integer, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { clients } from './clients.js';
import { deletedAt, exactDecimal, intId, isOneOf } from './columns.js';

/** What an item ships in: a case (box), a crate, a pallet, or as it is. */
export const CONTAINERS = ['box', 'crate', 'pallet', 'alone'] as const;
export type Container = (typeof CONTAINERS)[number];

export const items = pgTable(
  'items',
  {
  id: intId(),
  deletedAt: deletedAt(),
  clientId: uuid('client_id')
    .notNull()
    .references(() => clients.id),
  sku: text('sku').notNull(),
  stock: integer('stock').notNull().default(0),
  name: text('name').notNull(),
  description: text('description'),
  /** Each item is the unit as it ships, so its weight and size cover the whole packed unit. */
  container: text('container').$type<Container>().notNull(),
  weightLbs: exactDecimal('weight_lbs').notNull(),
  lengthIn: exactDecimal('length_in').notNull(),
  widthIn: exactDecimal('width_in').notNull(),
  heightIn: exactDecimal('height_in').notNull(),
  cost: exactDecimal('cost').notNull(),
  },
  () => [check('items_container', isOneOf('container', CONTAINERS))],
);
