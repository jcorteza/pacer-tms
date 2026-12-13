import type { Tx } from '../db.js';
import type { DocumentStatus } from '../schema/documents.js';
import { billingSettings, documents, invoiceAdjustments, invoiceCommunications, invoices, statusChangeLog } from '../schema.js';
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
  'paid', 'paid', 'partial payment received', 'sent', 'disputed',
  'sent', 'blocked', 'drafted', 'flagged', 'finalized',
] as const;

const SEED_MARKUP = '20.00';

export async function seedInvoices(tx: Tx, { orders: allOrders, shipments: allShipments }: Logistics, authorId: string, now: Date) {
  const yearCounts = new Map<number, number>();
  const rows = INVOICE_STATUSES.map((status, i) => {
    const order = allOrders[i];
    const createdAt = addDays(order.createdAt, 10);
    const year = createdAt.getUTCFullYear();
    const sequence = (yearCounts.get(year) ?? 0) + 1;
    yearCounts.set(year, sequence);
    const amount = allShipments
      .filter((s) => s.orderId === order.id)
      .reduce((sum, s) => sum + Number(s.declaredValue ?? 0) * 0.15, 0);
    return {
      number: `LF-${year}-${String(sequence).padStart(4, '0')}`,
      createdAt,
      sentAt: status === 'drafted' || status === 'finalized' ? null : addDays(createdAt, 1),
      paidAt: status === 'paid' ? addDays(createdAt, 12) : null,
      // Due 30 days on, so the older ones are overdue.
      deadline: addDays(createdAt, 30),
      clientId: order.clientId,
      orderId: order.id,
      amount: amount.toFixed(2),
      markupPercent: SEED_MARKUP,
      status,
    };
  });
  const inserted = await tx.insert(invoices).values(rows).returning();

  // A charge and a discount on one invoice, and what was said about two of them.
  await tx.insert(invoiceAdjustments).values([
    { invoiceId: inserted[3].id, kind: 'charge', description: 'Detention fee', amount: '150.00' },
    { invoiceId: inserted[3].id, kind: 'discount', description: 'Volume discount', amount: '50.00' },
  ]);
  await tx.insert(invoiceCommunications).values([
    { invoiceId: inserted[4].id, channel: 'Phone', occurredAt: daysAgo(now, 9), description: 'Left a voicemail about the disputed delivery date.', userId: authorId },
    { invoiceId: inserted[4].id, channel: 'Email', occurredAt: daysAgo(now, 8), description: 'Asked the client to confirm the proof of delivery.', userId: authorId },
    { invoiceId: inserted[6].id, channel: 'Email', occurredAt: daysAgo(now, 3), description: 'Told the client the invoice is held until the carrier’s invoice is validated.', userId: authorId },
  ]);
  await tx.insert(billingSettings).values({ id: 1, markupPercent: SEED_MARKUP, lateFeeMonthlyPercent: '1.50' });
  return inserted;
}

/**
 * 25 documents: labels, packing lists and bills of lading for shipments, insurance for carriers. The demo has
 * no files, so none has a link; a deployed company's would point to S3.
 */
export async function seedDocuments(tx: Tx, now: Date, { carriers: allCarriers, shipments: all }: Logistics) {
  // Most are on file; a few are still wanted, held up or have something wrong with them.
  const statusOf = (i: number): DocumentStatus => (i % 7 === 3 ? 'flagged' : i % 9 === 4 ? 'blocked' : all[i].sentAt ? 'on file' : 'requested');
  const created = (i: number) => addDays(all[i].createdAt, 1);

  const labels = [0, 2, 4, 6, 8, 13, 16, 20, 22, 24].map((i) => ({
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
