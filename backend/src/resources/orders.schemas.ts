import { z } from 'zod';
import { ORDER_STATUSES } from '../db/schema/orders.js';

const text = z.string().trim().min(1);
/** A moment with its time and offset, such as `2026-11-19T14:30:00-08:00`. A bare date or a time with no offset could mean different moments. */
const moment = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

export const orderItemLine = z.strictObject({ itemId: z.number().int(), quantity: z.number().int().min(1) });

/** A new order: its client, where it goes, when it's wanted, and what it's for. Status and estimate come later. */
export const newOrder = z.strictObject({
  clientId: z.uuid(),
  deliveryAddressId: z.uuid(),
  clientReference: text.optional(),
  requestedDeliveryAt: moment,
  notes: text.optional(),
  items: z
    .array(orderItemLine)
    .min(1)
    .refine((lines) => new Set(lines.map((line) => line.itemId)).size === lines.length, 'An item can only be on an order once'),
});
export type NewOrder = z.infer<typeof newOrder>;

/** What can change on an order. The client, address and items feed shipments, so they stay as they were. */
export const orderChanges = z
  .strictObject({
    status: z.enum(ORDER_STATUSES),
    notes: text.nullable(),
    clientReference: text.nullable(),
    requestedDeliveryAt: moment,
    estimatedDeliveryAt: moment.nullable(),
    /** Why, for the audit log only. Needed to reopen a fulfilled order. */
    reason: z.string().trim().min(1).max(100),
  })
  .partial()
  .refine((changes) => Object.keys(changes).some((key) => key !== 'reason'), 'Provide at least one field to update');
export type OrderChanges = z.infer<typeof orderChanges>;

/** `GET /orders`: a page, narrowed by a filter and by words in the number, client or destination. */
export const orderListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  filter: z.enum(['open', 'flagged', 'no plan']).optional(),
  search: z.string().trim().min(1).optional(),
});
export type OrderListQuery = z.infer<typeof orderListQuery>;
