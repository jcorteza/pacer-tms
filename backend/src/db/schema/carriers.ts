import { sql } from 'drizzle-orm';
import { boolean, check, pgTable, text, unique, uniqueIndex } from 'drizzle-orm/pg-core';
import { deletedAt, exactDecimal, intId, isOneOf, timestamptz } from './columns.js';
import { integer } from 'drizzle-orm/pg-core';

export const FMCSA_TYPES = ['usdot', 'mc'] as const;
export const CARRIER_MODES = [
  'Road FTL',
  'Road LTL',
  'Reefer',
  'Drayage',
  'Rail intermodal',
  'Ocean FCL',
  'Ocean LCL',
  'Air',
] as const;
export const SERVICE_LEVELS = [
  'Standard',
  'Expedited',
  'Same-day',
  'Threshold',
  'White glove',
  // Air freight's own tiers.
  'Deferred',
  'Express',
  'Express direct',
] as const;
export const RATE_UNITS = ['mile', 'container', 'kg', 'cwt', 'move'] as const;

/** For a check that every entry of a list column is one of a fixed set. */
const allOf = (column: string, values: readonly string[]) =>
  sql`${sql.identifier(column)} <@ array[${sql.raw(values.map((v) => `'${v}'`).join(', '))}]::text[]`;

export const carriers = pgTable(
  'carriers',
  {
    id: intId(),
    deletedAt: deletedAt(),
    name: text('name').notNull(),
    /** Standard Carrier Alpha Code. Not every carrier has one; airlines, for one, may not. */
    scac: text('scac'),
    contactName: text('contact_name').notNull(),
    contactPhone: text('contact_phone').notNull(),
    contactEmail: text('contact_email').notNull(),
    /** The carrier's federal registration number; fmcsaType says which kind it is. */
    fmcsaNumber: text('fmcsa_number').notNull(),
    fmcsaType: text('fmcsa_type').$type<(typeof FMCSA_TYPES)[number]>().notNull(),
    preferred: boolean('preferred').notNull().default(false),
    modes: text('modes').array().notNull().default([]),
    serviceLevels: text('service_levels').array().notNull().default([]),
    routes: text('routes').array().notNull().default([]),
    /** The basic rate before surcharges, per `rateUnit`. */
    rate: exactDecimal('rate'),
    rateUnit: text('rate_unit').$type<(typeof RATE_UNITS)[number]>(),
    minimumCharge: exactDecimal('minimum_charge'),
    notes: text('notes'),
  },
  (t) => [
    check('carriers_fmcsa_type', isOneOf('fmcsa_type', FMCSA_TYPES)),
    check('carriers_scac', sql`${t.scac} ~ '^[A-Z]{2,4}$'`),
    check('carriers_modes', allOf('modes', CARRIER_MODES)),
    check('carriers_service_levels', allOf('service_levels', SERVICE_LEVELS)),
    check('carriers_rate_unit', isOneOf('rate_unit', RATE_UNITS)),
    check('carriers_rate_has_unit', sql`${t.rate} is null or ${t.rateUnit} is not null`),
    check('carriers_rate_not_negative', sql`${t.rate} >= 0`),
    check('carriers_minimum_not_negative', sql`${t.minimumCharge} >= 0`),
    // No two live carriers share a name, however it is capitalised.
    uniqueIndex('carriers_live_name').on(sql`lower(${t.name})`).where(sql`${t.deletedAt} is null`),
  ],
);

/** Incoming invoices from carriers (Decision Log #28). Shipments point back here via shipments.carrier_invoice_id. */
export const carrierInvoices = pgTable(
  'carrier_invoices',
  {
  id: intId(),
  deletedAt: deletedAt(),
  receivedAt: timestamptz('received_at').notNull(),
  deadline: timestamptz('deadline').notNull(),
  carrierId: integer('carrier_id')
    .notNull()
    .references(() => carriers.id),
  invoiceNumber: text('invoice_number').notNull(),
  amount: exactDecimal('amount').notNull(),
  status: text('status').notNull(),
  url: text('url').notNull(),
  notes: text('notes'),
  },
  // So a shipment can point at (carrier, invoice) and only ever at its own carrier's invoice.
  (t) => [unique('carrier_invoices_carrier_id').on(t.carrierId, t.id)],
);
