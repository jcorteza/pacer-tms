import { sql } from 'drizzle-orm';
import { check, integer, jsonb, pgTable, text, uuid } from 'drizzle-orm/pg-core';
import { carriers } from './carriers.js';
import { clients } from './clients.js';
import { createdAt, deletedAt, intId, isOneOf } from './columns.js';
import { orders, shipments } from './orders.js';

/** Each type of document, with the letters its readable ID starts with and who owns it. */
export const DOCUMENT_TYPES = {
  'bill of lading': { prefix: 'BOL', owner: 'carrier' },
  'proof of delivery': { prefix: 'POD', owner: 'carrier' },
  'carrier insurance': { prefix: 'INS', owner: 'carrier' },
  'shipping label': { prefix: 'LBL', owner: 'client' },
  'packing list': { prefix: 'PKL', owner: 'client' },
  'custom paperwork': { prefix: 'CPW', owner: 'client' },
} as const;
export type DocumentType = keyof typeof DOCUMENT_TYPES;
export const DOCUMENT_TYPE_NAMES = Object.keys(DOCUMENT_TYPES) as [DocumentType, ...DocumentType[]];

/** On file means we have it and nothing is wrong. */
export const DOCUMENT_STATUSES = ['requested', 'on file', 'flagged', 'blocked'] as const;
export type DocumentStatus = (typeof DOCUMENT_STATUSES)[number];

const typesOwnedBy = (owner: 'carrier' | 'client') =>
  sql.raw(DOCUMENT_TYPE_NAMES.filter((type) => DOCUMENT_TYPES[type].owner === owner).map((type) => `'${type}'`).join(', '));

/**
 * Operational documents. Which owners apply depends on the type, so every
 * owner reference is nullable (Decision Log #29), but the owner a type calls for must be set:
 * a carrier insurance document needs a carrier; a shipping label needs a client.
 */
export const documents = pgTable(
  'documents',
  {
    id: intId(),
    deletedAt: deletedAt(),
    createdAt: createdAt(),
    type: text('type').$type<DocumentType>().notNull(),
    /** Type-specific extras, e.g. tracking code (label) or expiration (insurance). */
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    clientId: uuid('client_id').references(() => clients.id),
    orderId: integer('order_id').references(() => orders.id),
    shipmentId: integer('shipment_id').references(() => shipments.id),
    carrierId: integer('carrier_id').references(() => carriers.id),
    /** Where the file is stored (S3 when deployed). Empty until there is a file. */
    url: text('url'),
    status: text('status').$type<DocumentStatus>().notNull(),
    notes: text('notes'),
  },
  (t) => [
    check('documents_type', isOneOf('type', DOCUMENT_TYPE_NAMES)),
    check('documents_status', isOneOf('status', DOCUMENT_STATUSES)),
    check(
      'documents_has_owner',
      sql`(${t.type} in (${typesOwnedBy('carrier')}) and ${t.carrierId} is not null) or (${t.type} in (${typesOwnedBy('client')}) and ${t.clientId} is not null)`,
    ),
  ],
);
