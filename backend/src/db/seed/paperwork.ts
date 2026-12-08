import type { Tx } from '../db.js';
import type { DocumentStatus } from '../schema/documents.js';
import { documents, invoices, statusChangeLog } from '../schema.js';
import type { carriers, orders, shipments } from '../schema.js';
import { addDays, daysAgo, daysAhead } from './dates.js';

type Row<T extends { $inferSelect: unknown }> = T['$inferSelect'];
type Logistics = {
  carriers: Row<typeof carriers>[];
  orders: Row<typeof orders>[];
  shipments: Row<typeof shipments>[];
};

/** Client invoice status for each of the first ten orders; together they cover every invoice status. */
const INVOICE_STATUSES = [
  'payment received', 'payment received', 'partial payment received', 'sent', 'disputed',
  'sent', 'blocked', 'created', 'flagged', 'created',
];

export async function seedInvoices(tx: Tx, { orders: allOrders, shipments: allShipments }: Logistics) {
  const rows = INVOICE_STATUSES.map((status, i) => {
    const order = allOrders[i];
    const createdAt = addDays(order.createdAt, 10);
    const amount = allShipments
      .filter((s) => s.orderId === order.id)
      .reduce((sum, s) => sum + Number(s.declaredValue ?? 0) * 0.15, 0);
    return {
      createdAt,
      sentAt: status === 'created' ? null : addDays(createdAt, 1),
      paidAt: status === 'payment received' ? addDays(createdAt, 12) : null,
      clientId: order.clientId,
      orderId: order.id,
      amount: amount.toFixed(2),
      status,
    };
  });
  return tx.insert(invoices).values(rows).returning();
}

/**
 * 25 documents: labels, packing lists and bills of lading for shipments, insurance for carriers. The demo has
 * no files, so none has a link; a deployed company's would point to S3.
 */
export async function seedDocuments(tx: Tx, now: Date, { carriers: allCarriers, shipments: all }: Logistics) {
  // Most are on file; a few are still wanted, held up or have something wrong with them.
  const statusOf = (i: number): DocumentStatus => (i % 7 === 3 ? 'flagged' : i % 9 === 4 ? 'blocked' : all[i].sentAt ? 'on file' : 'requested');
  const created = (i: number) => addDays(all[i].createdAt, 1);

  const labels = [0, 2, 4, 6, 8, 13, 16, 20, 24, 28].map((i) => ({
    type: 'shipping label' as const,
    metadata: { trackingCode: all[i].trackingCode },
    clientId: all[i].clientId,
    orderId: all[i].orderId,
    shipmentId: all[i].id,
    status: statusOf(i),
    createdAt: created(i),
  }));
  const billsOfLading = [1, 3, 5, 10, 12, 14].map((i) => ({
    type: 'bill of lading' as const,
    metadata: {},
    clientId: all[i].clientId,
    orderId: all[i].orderId,
    shipmentId: all[i].id,
    carrierId: all[i].carrierId ?? allCarriers[0].id,
    status: statusOf(i),
    createdAt: created(i),
  }));
  const packingLists = [7, 9, 15, 18, 21].map((i) => ({
    type: 'packing list' as const,
    metadata: {},
    clientId: all[i].clientId,
    orderId: all[i].orderId,
    shipmentId: all[i].id,
    status: statusOf(i),
    createdAt: created(i),
  }));
  const insurance = allCarriers.slice(0, 4).map((carrier, n) => ({
    type: 'carrier insurance' as const,
    metadata: { expiration: daysAhead(now, [200, 90, 25, -10][n]).toISOString().slice(0, 10) },
    carrierId: carrier.id,
    status: n === 3 ? ('flagged' as const) : ('on file' as const),
    createdAt: daysAgo(now, 40 - n * 5),
  }));

  return tx.insert(documents).values([...labels, ...billsOfLading, ...packingLists, ...insurance]).returning();
}

/** The audit trail the API would have written: creation of every order and shipment, plus status moves. */
export async function seedStatusLog(
  tx: Tx,
  { orders: allOrders, shipments: all }: Logistics,
  actors: { dispatcher: string; warehouse: string },
) {
  const entry = (entityType: string, id: number, action: string, description: string, userId: string, at: Date) => ({
    entityType,
    entityId: String(id),
    action,
    description,
    userId,
    at,
  });

  const rows = [
    ...allOrders.map((o) => entry('order', o.id, 'create', `Created order ORD-${o.id}`, actors.dispatcher, o.createdAt)),
    ...all.flatMap((s) => [
      entry('shipment', s.id, 'create', `Created shipment ${s.trackingCode}`, actors.dispatcher, s.createdAt),
      ...(s.sentAt ? [entry('shipment', s.id, 'update', 'Status changed to in transit', actors.warehouse, s.sentAt)] : []),
      ...(s.deliveredAt ? [entry('shipment', s.id, 'update', 'Status changed to delivered', actors.warehouse, s.deliveredAt)] : []),
    ]),
  ];
  return tx.insert(statusChangeLog).values(rows).returning();
}
