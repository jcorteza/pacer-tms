import { z } from 'zod';
import { moment } from '../common/moment.js';
import { CARRIER_MODES } from '../db/schema/carriers.js';
import { SHIPMENT_STATUSES } from '../db/schema/orders.js';

const mode = z.enum(CARRIER_MODES);

/** `GET /shipments`: a page, narrowed by status and by mode. */
export const shipmentListQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  status: z.enum(SHIPMENT_STATUSES).optional(),
  mode: mode.optional(),
});
export type ShipmentListQuery = z.infer<typeof shipmentListQuery>;

/** `GET /shipments/counts`: the tiles follow the mode filter, never the status. */
export const shipmentCountsQuery = z.object({ mode: mode.optional() });
export type ShipmentCountsQuery = z.infer<typeof shipmentCountsQuery>;

const plannedLine = z.strictObject({ itemId: z.number().int(), itemCount: z.number().int().min(1), mode });
export type PlannedLine = z.infer<typeof plannedLine>;

/** One shipment of an order's item. The client, address, container and weight come from the order and item. */
export const newShipment = z.strictObject({ orderId: z.number().int(), itemId: z.number().int(), itemCount: z.number().int().min(1), mode });
export type NewShipment = z.infer<typeof newShipment>;

/** All of an order's unplanned shipments at once, or none. */
export const shipmentPlan = z.strictObject({ orderId: z.number().int(), shipments: z.array(plannedLine).min(1) });
export type ShipmentPlan = z.infer<typeof shipmentPlan>;

/** What can change on a shipment. Its order, item and count stay as planned. */
export const shipmentChanges = z
  .strictObject({
    status: z.enum(SHIPMENT_STATUSES),
    mode,
    carrierId: z.number().int().nullable(),
    pickupWarehouseId: z.number().int().nullable(),
    estimatedDeliveryAt: moment.nullable(),
    carrierInvoiceId: z.number().int().nullable(),
    notes: z.string().trim().min(1).nullable(),
    /** Why, for the audit log only. Needed to take a delivered shipment back to being active. */
    reason: z.string().trim().min(1).max(100),
  })
  .partial()
  .refine((changes) => Object.keys(changes).some((key) => key !== 'reason'), 'Provide at least one field to update');
export type ShipmentChanges = z.infer<typeof shipmentChanges>;

/** A route: its stops in order, replacing whatever it had. */
export const routeStops = z.strictObject({
  stops: z.array(
    z.strictObject({
      label: z.string().trim().min(1),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    }),
  ),
});
export type RouteStops = z.infer<typeof routeStops>;
