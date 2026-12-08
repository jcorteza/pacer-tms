import { sql } from 'drizzle-orm';
import { jsonb, pgTable, text, unique, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { deletedAt, uuidId } from './columns.js';

export type Contact = { name: string; email: string; phone: string };

export const clients = pgTable(
  'clients',
  {
    id: uuidId(),
    deletedAt: deletedAt(),
    name: text('name').notNull(),
    address: text('address').notNull(),
    city: text('city').notNull(),
    state: text('state').notNull(),
    zip: text('zip').notNull(),
    /** The accounting contact; empty means the contact person is used. */
    billingContact: jsonb('billing_contact').$type<Contact>(),
    /** The contact person. */
    shippingContact: jsonb('shipping_contact').$type<Contact>().notNull(),
    notes: text('notes'),
  },
  (t) => [
    // No two live clients share a name, however it is capitalised.
    uniqueIndex('clients_live_name').on(sql`lower(${t.name})`).where(sql`${t.deletedAt} is null`),
  ],
);

export const shippingAddresses = pgTable(
  'shipping_addresses',
  {
    id: uuidId(),
    deletedAt: deletedAt(),
    clientId: uuid('client_id')
      .notNull()
      .references(() => clients.id),
    nickname: text('nickname'),
    address: text('address').notNull(),
    city: text('city').notNull(),
    state: text('state').notNull(),
    zip: text('zip').notNull(),
  },
  // So an order can name its client and its address together, and the database checks they belong.
  (t) => [unique('shipping_addresses_client_id').on(t.clientId, t.id)],
);
