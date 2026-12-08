import { sql } from 'drizzle-orm';
import { check, foreignKey, integer, pgTable, primaryKey, text, uuid } from 'drizzle-orm/pg-core';
import { carrierInvoices, carriers } from './carriers.js';
import { clients, shippingAddresses } from './clients.js';
import { createdAt, deletedAt, exactDecimal, intId, isOneOf, timestamptz } from './columns.js';
import { items } from './items.js';
import { users } from './users.js';
import { buildingCodes, warehouseCodes } from './warehouses.js';

export const ORDER_STATUSES = ['open', 'in progress', 'closed', 'fulfilled', 'flagged'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const orders = pgTable(
  'orders',
  {
    id: intId(),
    deletedAt: deletedAt(),
    /** The client's own purchase order number, if they gave one. */
    clientReference: text('client_reference'),
    createdAt: createdAt(),
    /** Set when the status becomes fulfilled, and cleared if the order goes back to being worked on. */
    fulfilledAt: timestamptz('fulfilled_at'),
    /** Set when the status becomes closed, and cleared if it is reopened. */
    closedAt: timestamptz('closed_at'),
    clientId: uuid('client_id')
      .notNull()
      .references(() => clients.id),
    /** Where the order is going: one of the client's saved addresses. Pickup and routes belong to shipments. */
    deliveryAddressId: uuid('delivery_address_id').notNull(),
    status: text('status').$type<OrderStatus>().notNull(),
    /** A calendar day, kept at noon UTC. What the client asked for. */
    requestedDeliveryAt: timestamptz('requested_delivery_at').notNull(),
    /** A calendar day, kept at noon UTC. Empty until a dispatcher sets it. */
    estimatedDeliveryAt: timestamptz('estimated_delivery_at'),
    notes: text('notes'),
  },
  (t) => [
    check('orders_status', isOneOf('status', ORDER_STATUSES)),
    foreignKey({
      name: 'orders_delivery_address_fkey',
      columns: [t.clientId, t.deliveryAddressId], foreignColumns: [shippingAddresses.clientId, shippingAddresses.id],
    }),
  ],
);

/** What an order is for: each item with how many. Shipments are planned from these later. */
export const orderItems = pgTable(
  'order_items',
  {
    orderId: integer('order_id')
      .notNull()
      .references(() => orders.id),
    itemId: integer('item_id')
      .notNull()
      .references(() => items.id),
    quantity: integer('quantity').notNull(),
  },
  (t) => [primaryKey({ columns: [t.orderId, t.itemId] }), check('order_items_quantity', sql`${t.quantity} > 0`)],
);

/** An order has many shipments; each shipment carries one item (Decision Log #26). */
export const shipments = pgTable('shipments', {
  id: intId(),
  deletedAt: deletedAt(),
  trackingCode: uuid('tracking_code').notNull().unique().defaultRandom(),
  orderId: integer('order_id')
    .notNull()
    .references(() => orders.id),
  clientId: uuid('client_id')
    .notNull()
    .references(() => clients.id),
  createdAt: createdAt(),
  itemId: integer('item_id')
    .notNull()
    .references(() => items.id),
  itemCount: integer('item_count').notNull(),
  deliveryAddressId: uuid('delivery_address_id')
    .notNull()
    .references(() => shippingAddresses.id),
  /** pallet or crate. */
  container: text('container').notNull(),
  weight: exactDecimal('weight').notNull(),
  volume: exactDecimal('volume'),
  status: text('status').notNull(),
  /** Free-text contents, e.g. "2000 units of steel pipe" (Decision Log #10). */
  contents: text('contents'),
  estimatedDeliveryAt: timestamptz('estimated_delivery_at'),
  sentAt: timestamptz('sent_at'),
  deliveredAt: timestamptz('delivered_at'),
  carrierId: integer('carrier_id').references(() => carriers.id),
  carrierTrackingNumber: text('carrier_tracking_number'),
  /** The carrier invoice that bills this shipment, once one arrives. */
  carrierInvoiceId: integer('carrier_invoice_id').references(() => carrierInvoices.id),
  serviceLevel: text('service_level'),
  paymentTerms: text('payment_terms'),
  declaredValue: exactDecimal('declared_value'),
  /** Null means not entered; no separate insured flag (Decision Log #27). */
  insuranceCoverage: exactDecimal('insurance_coverage'),
  notes: text('notes'),
});

/** One row per scan of a shipment's label as it passes through a warehouse. */
export const shipmentHandoffs = pgTable('shipment_handoffs', {
  id: intId(),
  shipmentId: integer('shipment_id')
    .notNull()
    .references(() => shipments.id),
  warehouseId: integer('warehouse_id')
    .notNull()
    .references(() => warehouseCodes.id),
  buildingId: integer('building_id').references(() => buildingCodes.id),
  scannedBy: uuid('scanned_by')
    .notNull()
    .references(() => users.id),
  scannedAt: timestamptz('scanned_at').notNull().defaultNow(),
});
