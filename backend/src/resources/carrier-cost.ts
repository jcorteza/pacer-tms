import { type SQL, sql } from 'drizzle-orm';
import type { Db, Tx } from '../db/db.js';
import { toCents } from './invoice-money.js';

/**
 * What carriers charged for each order, in cents: every carrier invoice is split over the shipments it bills by their
 * weight, and an order takes the shares of its own shipments. Deleted shipments and invoices count for nothing. An
 * order none of whose shipments is billed has no entry.
 */
export async function carrierCostsOf(db: Db | Tx, orderIds?: number[]) {
  const only: SQL = orderIds ? sql`and s.order_id in (${sql.join(orderIds.map((id) => sql`${id}`), sql`, `)})` : sql``;
  const { rows } = await db.execute<{ orderId: number; cost: string }>(sql`
    select s.order_id as "orderId", sum(ci.amount * s.weight / w.total)::numeric(14, 2)::text as cost
    from shipments s
    join carrier_invoices ci on ci.id = s.carrier_invoice_id and ci.deleted_at is null
    join (
      select carrier_invoice_id, sum(weight) as total
      from shipments
      where deleted_at is null and carrier_invoice_id is not null
      group by carrier_invoice_id
    ) w on w.carrier_invoice_id = s.carrier_invoice_id
    where s.deleted_at is null and w.total > 0 ${only}
    group by s.order_id`);
  return new Map(rows.map((row) => [row.orderId, toCents(row.cost)]));
}
