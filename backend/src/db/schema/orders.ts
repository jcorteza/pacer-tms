import { sql } from 'drizzle-orm';
import { check, foreignKey, integer, numeric, pgTable, primaryKey, text, unique, uuid } from 'drizzle-orm/pg-core';
import { CARRIER_MODES, carrierInvoices, carriers } from './carriers.js';
import { clients, shippingAddresses } from './clients.js';
import { createdAt, deletedAt, exactDecimal, intId, isOneOf, timestamptz } from './columns.js';
import { CONTAINERS, type Container, items } from './items.js';
import { users } from './users.js';
import { buildingCodes, warehouseCodes } from './warehouses.js';

export const ORDER_STATUSES = ['open', 'in progress', 'closed', 'fulfilled', 'flagged'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
/** Statuses that mean nothing more is to be done for the order. */
export const FINISHED_ORDER_STATUSES: OrderStatus[] = ['closed', 'fulfilled'];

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
    clientId: uuid('client_id')
      .notNull()
      .references(() => clients.id),
    /** Where the order is going: one of the client's saved addresses. Pickup and routes belong to shipments. */
    deliveryAddressId: uuid('delivery_address_id').notNull(),
    status: text('status').$type<OrderStatus>().notNull(),
    /** The moment the client asked for delivery. */
    requestedDeliveryAt: timestamptz('requested_delivery_at').notNull(),
    /** The moment the delivery is now expected. Empty until a dispatcher sets it. */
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

export const SHIPMENT_STATUSES = ['pending', 'incoming', 'in transit', 'arrived', 'delayed', 'flagged', 'delivered'] as const;
export type ShipmentStatus = (typeof SHIPMENT_STATUSES)[number];

/** An order has many shipments; each shipment carries one item (Decision Log #26). */
export const shipments = pgTable(
  'shipments',
  {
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
    /** How many of the item's packed units (3 pallets, 8 cases). */
    itemCount: integer('item_count').notNull(),
    deliveryAddressId: uuid('delivery_address_id')
      .notNull()
      .references(() => shippingAddresses.id),
    /** Copied from the item when the shipment is planned. */
    container: text('container').$type<Container>().notNull(),
    mode: text('mode').$type<(typeof CARRIER_MODES)[number]>().notNull(),
    /** Where it is picked up. */
    pickupWarehouseId: integer('pickup_warehouse_id').references(() => warehouseCodes.id),
    weight: exactDecimal('weight').notNull(),
    volume: exactDecimal('volume'),
    status: text('status').$type<ShipmentStatus>().notNull(),
    /** Free-text contents, e.g. "2000 units of steel pipe" (Decision Log #10). */
    contents: text('contents'),
    estimatedDeliveryAt: timestamptz('estimated_delivery_at'),
    sentAt: timestamptz('sent_at'),
    deliveredAt: timestamptz('delivered_at'),
    carrierId: integer('carrier_id').references(() => carriers.id),
    carrierTrackingNumber: text('carrier_tracking_number'),
    /** The carrier invoice that bills this shipment, once one arrives: always its own carrier's. */
    carrierInvoiceId: integer('carrier_invoice_id'),
    serviceLevel: text('service_level'),
    paymentTerms: text('payment_terms'),
    declaredValue: exactDecimal('declared_value'),
    /** Null means not entered; no separate insured flag (Decision Log #27). */
    insuranceCoverage: exactDecimal('insurance_coverage'),
    notes: text('notes'),
  },
  (t) => [
    check('shipments_status', isOneOf('status', SHIPMENT_STATUSES)),
    check('shipments_mode', isOneOf('mode', CARRIER_MODES)),
    check('shipments_container', isOneOf('container', CONTAINERS)),
    check('shipments_item_count', sql`${t.itemCount} > 0`),
    // An invoice needs a carrier (a foreign key skips a missing column) and must be that carrier's.
    check('shipments_invoice_has_carrier', sql`${t.carrierInvoiceId} is null or ${t.carrierId} is not null`),
    foreignKey({
      name: 'shipments_carrier_invoice_fkey',
      columns: [t.carrierId, t.carrierInvoiceId],
      foreignColumns: [carrierInvoices.carrierId, carrierInvoices.id],
    }),
  ],
);

/** A shipment's route: its stops in order, each a place with coordinates. A reroute replaces them. */
export const shipmentStops = pgTable(
  'shipment_stops',
  {
    id: intId(),
    shipmentId: integer('shipment_id')
      .notNull()
      .references(() => shipments.id),
    position: integer('position').notNull(),
    label: text('label').notNull(),
    latitude: numeric('latitude', { precision: 9, scale: 6 }).notNull(),
    longitude: numeric('longitude', { precision: 9, scale: 6 }).notNull(),
  },
  (t) => [
    unique('shipment_stops_position').on(t.shipmentId, t.position),
    check('shipment_stops_position_from_one', sql`${t.position} >= 1`),
    check('shipment_stops_latitude', sql`${t.latitude} between -90 and 90`),
    check('shipment_stops_longitude', sql`${t.longitude} between -180 and 180`),
  ],
);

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
