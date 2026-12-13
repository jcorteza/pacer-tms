import { z } from 'zod';
import { moment } from '../common/moment.js';
import { INCOMING_STATUSES } from '../db/schema/carriers.js';
import { ADJUSTMENT_KINDS, COMMUNICATION_CHANNELS, OUTGOING_STATUSES } from '../db/schema/finance.js';

const text = z.string().trim().min(1);
/** Money as a number with up to two decimals. */
const amount = z.number().multipleOf(0.01);
const percentage = z.number().min(0).multipleOf(0.01);
/** Why an invoice has the status it has. Cleared by sending null. */
const notes = z.string().trim().min(1).nullable();
const hasAChange = (changes: object) => Object.keys(changes).some((key) => key !== 'reason');

/** An outgoing invoice is made from an order: its amount is calculated, never sent. */
export const newInvoice = z.strictObject({ orderId: z.number().int() });
export type NewInvoice = z.infer<typeof newInvoice>;

/** What can change on an outgoing invoice. Its amount, markup, number and order are fixed. */
export const invoiceChanges = z
  .strictObject({ status: z.enum(OUTGOING_STATUSES), deadline: moment, notes })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, 'Provide at least one field to update');
export type InvoiceChanges = z.infer<typeof invoiceChanges>;

export const newAdjustment = z.strictObject({ kind: z.enum(ADJUSTMENT_KINDS), description: text, amount: amount.positive() });
export type NewAdjustment = z.infer<typeof newAdjustment>;

export const newCommunication = z.strictObject({ channel: z.enum(COMMUNICATION_CHANNELS), occurredAt: moment, description: text });
export type NewCommunication = z.infer<typeof newCommunication>;

/** An incoming invoice is typed in from the carrier's file. */
export const newCarrierInvoice = z.strictObject({ carrierId: z.number().int(), invoiceNumber: text, amount: amount.min(0), deadline: moment });
export type NewCarrierInvoice = z.infer<typeof newCarrierInvoice>;

/** A correction to an incoming invoice. Changing the amount says why, for the audit log only. */
export const carrierInvoiceChanges = z
  .strictObject({
    status: z.enum(INCOMING_STATUSES),
    amount: amount.min(0),
    deadline: moment,
    notes,
    reason: z.string().trim().min(1).max(100),
  })
  .partial()
  .refine(hasAChange, 'Provide at least one field to update');
export type CarrierInvoiceChanges = z.infer<typeof carrierInvoiceChanges>;

export const billingChanges = z
  .strictObject({ markupPercent: percentage, lateFeeMonthlyPercent: percentage })
  .partial()
  .refine((changes) => Object.keys(changes).length > 0, 'Provide at least one field to update');
export type BillingChanges = z.infer<typeof billingChanges>;

const ALL_STATUSES = [...new Set([...OUTGOING_STATUSES, ...INCOMING_STATUSES])] as [string, ...string[]];

/** `GET /financials`: a page of both kinds, narrowed by direction, status, company words and overdue. */
export const financialsQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  direction: z.enum(['incoming', 'outgoing']).optional(),
  status: z.enum(ALL_STATUSES).optional(),
  company: z.string().trim().min(1).optional(),
  overdue: z.literal('true').optional(),
});
export type FinancialsQuery = z.infer<typeof financialsQuery>;

/** `GET /financials/counts`: the tiles follow direction and company, never status. */
export const financialsCountsQuery = z.strictObject({
  direction: z.enum(['incoming', 'outgoing']).optional(),
  company: z.string().trim().min(1).optional(),
});
export type FinancialsCountsQuery = z.infer<typeof financialsCountsQuery>;
