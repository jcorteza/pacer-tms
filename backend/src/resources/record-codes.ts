import { type SQLWrapper, sql } from 'drizzle-orm';
import { shippingAddresses } from '../db/schema.js';

/** The readable numbers people see: ORD-12 for an order, ORD-12-34 for shipment 34 of it. */
export const orderCode = (orderId: number) => `ORD-${orderId}`;
export const shipmentCode = (orderId: number, shipmentId: number) => `ORD-${orderId}-${shipmentId}`;

/** The same numbers worked out in a query, from the columns that hold the ids. */
export const orderCodeSql = (orderId: SQLWrapper) => sql<string>`'ORD-' || ${orderId}`;
export const shipmentCodeSql = (orderId: SQLWrapper, shipmentId: SQLWrapper) => sql<string>`'ORD-' || ${orderId} || '-' || ${shipmentId}`;

/** Where an order or shipment is going, as one object, from a query joined to its shipping address. */
export const destination = sql<{ id: string; nickname: string | null; address: string; city: string; state: string; zip: string }>`jsonb_build_object(
  'id', ${shippingAddresses.id}, 'nickname', ${shippingAddresses.nickname}, 'address', ${shippingAddresses.address},
  'city', ${shippingAddresses.city}, 'state', ${shippingAddresses.state}, 'zip', ${shippingAddresses.zip})`;
