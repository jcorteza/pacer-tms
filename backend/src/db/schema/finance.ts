import { sql } from 'drizzle-orm';
import { check, integer, numeric, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { clients } from './clients.js';
import { createdAt, deletedAt, exactDecimal, intId, isOneOf, timestamptz } from './columns.js';
import { orders } from './orders.js';
import { users } from './users.js';

export const OUTGOING_STATUSES = [
  'drafted',
  'finalized',
  'sent',
  'blocked',
  'flagged',
  'partial payment received',
  'disputed',
  'paid',
] as const;
export type OutgoingStatus = (typeof OUTGOING_STATUSES)[number];

export const ADJUSTMENT_KINDS = ['charge', 'discount'] as const;
export const COMMUNICATION_CHANNELS = ['Email', 'Phone', 'In person'] as const;

/** A percentage to two decimals: a markup or a late fee. */
const percent = (name: string) => numeric(name, { precision: 5, scale: 2 });

/** Outgoing invoices to clients, generated from an order's carrier costs. (Incoming carrier invoices live in carriers.ts.) */
export const invoices = pgTable(
  'invoices',
  {
    id: intId(),
    deletedAt: deletedAt(),
    /** LF-<year>-<number>, numbered through each year. */
    number: text('number').notNull().unique(),
    createdAt: createdAt(),
    sentAt: timestamptz('sent_at'),
    paidAt: timestamptz('paid_at'),
    /** When it falls due: 30 days after it was made, or as extended. */
    deadline: timestamptz('deadline').notNull(),
    clientId: uuid('client_id')
      .notNull()
      .references(() => clients.id),
    orderId: integer('order_id')
      .notNull()
      .references(() => orders.id),
    /** The order's carrier cost with the markup of the day, fixed when the invoice was made. Adjustments and a late fee come on top. */
    amount: exactDecimal('amount').notNull(),
    markupPercent: percent('markup_percent').notNull(),
    status: text('status').$type<OutgoingStatus>().notNull(),
    url: text('url'),
    notes: text('notes'),
  },
  (t) => [
    check('invoices_status', isOneOf('status', OUTGOING_STATUSES)),
    check('invoices_amount_not_negative', sql`${t.amount} >= 0`),
    check('invoices_markup_not_negative', sql`${t.markupPercent} >= 0`),
    // One invoice for an order, though a deleted one may be made again.
    uniqueIndex('invoices_live_order').on(t.orderId).where(sql`${t.deletedAt} is null`),
  ],
);

/** A charge or a discount on an outgoing invoice. The invoice's own amount is calculated and never changes. */
export const invoiceAdjustments = pgTable(
  'invoice_adjustments',
  {
    id: intId(),
    invoiceId: integer('invoice_id')
      .notNull()
      .references(() => invoices.id),
    kind: text('kind').$type<(typeof ADJUSTMENT_KINDS)[number]>().notNull(),
    description: text('description').notNull(),
    amount: exactDecimal('amount').notNull(),
    createdAt: createdAt(),
  },
  (t) => [check('invoice_adjustments_kind', isOneOf('kind', ADJUSTMENT_KINDS)), check('invoice_adjustments_amount', sql`${t.amount} > 0`)],
);

/** Append-only: what was said to whom about an outgoing invoice. */
export const invoiceCommunications = pgTable(
  'invoice_communications',
  {
    id: intId(),
    invoiceId: integer('invoice_id')
      .notNull()
      .references(() => invoices.id),
    channel: text('channel').$type<(typeof COMMUNICATION_CHANNELS)[number]>().notNull(),
    occurredAt: timestamptz('occurred_at').notNull(),
    /** What was said. Not the invoice's notes, which say why it has its status. */
    description: text('description').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    createdAt: createdAt(),
  },
  () => [check('invoice_communications_channel', isOneOf('channel', COMMUNICATION_CHANNELS))],
);

/** The company's billing rules: one row. Accounting Management sets them. */
export const billingSettings = pgTable(
  'billing_settings',
  {
    id: integer('id').primaryKey(),
    /** Added to an order's carrier cost to make an invoice. */
    markupPercent: percent('markup_percent').notNull(),
    /** Charged on a late invoice for each 30 days, or part of them, it is late. */
    lateFeeMonthlyPercent: percent('late_fee_monthly_percent').notNull(),
  },
  (t) => [
    check('billing_settings_one_row', sql`${t.id} = 1`),
    check('billing_settings_markup', sql`${t.markupPercent} >= 0`),
    check('billing_settings_late_fee', sql`${t.lateFeeMonthlyPercent} >= 0`),
  ],
);
