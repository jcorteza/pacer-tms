import { Inject, Injectable } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, inArray, isNull, sql } from 'drizzle-orm';
import type { Db } from '../db/db.js';
import { carrierInvoices, invoiceAdjustments, invoices, shipments } from '../db/schema.js';
import { containing } from '../common/like.js';
import { buildPage, pageWindow } from '../common/pagination.js';
import { BillingSettingsService } from './billing-settings.service.js';
import { carrierCostsOf } from './carrier-cost.js';
import { fromCents, lateFeeOf, toCents, withMarkup } from './invoice-money.js';
import type { FinancialsCountsQuery, FinancialsQuery } from './invoices.schemas.js';
import { orderCode, shipmentCode } from './record-codes.js';

export const PAGE_SIZE = 10;

/** Both kinds of invoice as one list. Paid ones are left out in the query, so they are never fetched. */
const COMBINED = sql`(
  select 'outgoing'::text as kind, i.id, i.number, c.name as company, i.status, i.created_at as date, i.deadline
  from invoices i join clients c on c.id = i.client_id
  where i.deleted_at is null
  union all
  select 'incoming'::text, ci.id, ci.invoice_number, ca.name, ci.status, ci.received_at, ci.deadline
  from carrier_invoices ci join carriers ca on ca.id = ci.carrier_id
  where ci.deleted_at is null
) combined`;

type RawRow = { kind: 'outgoing' | 'incoming'; id: number; number: string; company: string; status: string; date: string; deadline: string };
type Row = Omit<RawRow, 'date' | 'deadline'> & { date: Date; deadline: Date };

@Injectable()
export class FinancialsService {
  constructor(
    @InjectDrizzle() private readonly db: Db,
    @Inject(BillingSettingsService) private readonly billing: BillingSettingsService,
  ) {}

  /** A page of invoices, newest first, narrowed by direction, status, company words and overdue. */
  async list({ page, direction, status, company, overdue }: FinancialsQuery) {
    const now = new Date();
    const where = this.where({ direction, company }, now, { status, overdue });
    const { limit, offset } = pageWindow(page, PAGE_SIZE);
    const [{ rows }, { rows: totals }] = await Promise.all([
      this.db.execute<RawRow>(sql`select * from ${COMBINED} where ${where} order by date desc, id desc, kind limit ${limit} offset ${offset}`),
      this.db.execute<{ total: number }>(sql`select count(*)::int as total from ${COMBINED} where ${where}`),
    ]);
    // A raw query gives timestamps as text.
    const dated = rows.map((row) => ({ ...row, date: new Date(row.date), deadline: new Date(row.deadline) }));
    return buildPage(await this.describe(dated, now), { total: totals[0].total, page, pageSize: PAGE_SIZE });
  }

  /** How many are blocked, flagged, disputed and overdue, following direction and company but never status. */
  async counts({ direction, company }: FinancialsCountsQuery) {
    const now = new Date();
    const { rows } = await this.db.execute<{ blocked: number; flagged: number; disputed: number; overdue: number }>(sql`
      select
        (count(*) filter (where status = 'blocked'))::int as blocked,
        (count(*) filter (where status = 'flagged'))::int as flagged,
        (count(*) filter (where status = 'disputed'))::int as disputed,
        (count(*) filter (where deadline < ${now}))::int as overdue
      from ${COMBINED} where ${this.where({ direction, company }, now, {})}`);
    return rows[0];
  }

  /**
   * How many invoices need attention: flagged, blocked or disputed, or past their deadline. Each counts once, whichever
   * of those it is, and paid ones never do.
   */
  async needingAttention() {
    const { rows } = await this.db.execute<{ total: number }>(sql`
      select count(*)::int as total from ${COMBINED}
      where status <> 'paid' and (status in ('flagged', 'blocked', 'disputed') or deadline < ${new Date()})`);
    return rows[0].total;
  }

  /** The orders ready to bill: they have a carrier cost and no invoice. Each says what its invoice would be. */
  async billable() {
    const { markupPercent } = await this.billing.get();
    const costs = await carrierCostsOf(this.db);
    if (costs.size === 0) return [];
    const { rows } = await this.db.execute<{ id: number; client: string }>(sql`
      select o.id, c.name as client
      from orders o join clients c on c.id = o.client_id
      where o.deleted_at is null
        and o.id in (${sql.join([...costs.keys()].map((id) => sql`${id}`), sql`, `)})
        and not exists (select 1 from invoices i where i.order_id = o.id and i.deleted_at is null)
      order by o.id`);
    return rows.map((row) => ({
      id: row.id,
      code: orderCode(row.id),
      client: row.client,
      carrierCost: fromCents(costs.get(row.id)!),
      amount: fromCents(withMarkup(costs.get(row.id)!, markupPercent)),
    }));
  }

  /** The conditions: paid is never listed; direction and company narrow both lists and counts; status and overdue only the list. */
  private where(
    { direction, company }: Pick<FinancialsQuery, 'direction' | 'company'>,
    now: Date,
    { status, overdue }: Pick<FinancialsQuery, 'status' | 'overdue'>,
  ) {
    const words = (company ?? '').split(/\s+/).filter(Boolean);
    return sql.join(
      [
        sql`status <> 'paid'`,
        ...(direction ? [sql`kind = ${direction}`] : []),
        ...words.map((word) => sql`company ilike ${containing(word)}`),
        ...(status ? [sql`status = ${status}`] : []),
        ...(overdue ? [sql`deadline < ${now}`] : []),
      ],
      sql` and `,
    );
  }

  /** Each row with its reference (an order, or the shipments an invoice bills), its amount and whether it is overdue. */
  private async describe(rows: Row[], now: Date) {
    const outgoing = rows.filter((row) => row.kind === 'outgoing').map((row) => row.id);
    const incoming = rows.filter((row) => row.kind === 'incoming').map((row) => row.id);
    const { lateFeeMonthlyPercent } = await this.billing.get();

    const [own, adjustments, amounts, billed] = await Promise.all([
      outgoing.length ? this.db.select({ id: invoices.id, orderId: invoices.orderId, amount: invoices.amount }).from(invoices).where(inArray(invoices.id, outgoing)) : [],
      outgoing.length
        ? this.db
            .select({ invoiceId: invoiceAdjustments.invoiceId, net: sql<string>`sum(case when ${invoiceAdjustments.kind} = 'charge' then ${invoiceAdjustments.amount} else -${invoiceAdjustments.amount} end)::numeric(12, 2)::text` })
            .from(invoiceAdjustments)
            .where(inArray(invoiceAdjustments.invoiceId, outgoing))
            .groupBy(invoiceAdjustments.invoiceId)
        : [],
      incoming.length ? this.db.select({ id: carrierInvoices.id, amount: carrierInvoices.amount }).from(carrierInvoices).where(inArray(carrierInvoices.id, incoming)) : [],
      incoming.length
        ? this.db
            .select({ id: shipments.id, orderId: shipments.orderId, invoiceId: shipments.carrierInvoiceId })
            .from(shipments)
            .where(and(inArray(shipments.carrierInvoiceId, incoming), isNull(shipments.deletedAt)))
            .orderBy(shipments.orderId, shipments.id)
        : [],
    ]);

    return rows.map((row) => {
      const base = { key: `${row.kind}-${row.id}`, kind: row.kind, id: row.id, number: row.number, company: row.company, status: row.status, date: row.date, deadline: row.deadline, overdue: row.deadline < now };
      if (row.kind === 'incoming') {
        return {
          ...base,
          reference: billed.filter((s) => s.invoiceId === row.id).map((s) => ({ kind: 'shipment' as const, id: s.id, code: shipmentCode(s.orderId, s.id) })),
          amount: amounts.find((a) => a.id === row.id)!.amount,
        };
      }
      const invoice = own.find((i) => i.id === row.id)!;
      const adjustedCents = toCents(invoice.amount) + toCents(adjustments.find((a) => a.invoiceId === row.id)?.net ?? '0');
      const fee = lateFeeOf(adjustedCents, row.deadline, now, lateFeeMonthlyPercent, false);
      return {
        ...base,
        reference: [{ kind: 'order' as const, id: invoice.orderId, code: orderCode(invoice.orderId) }],
        amount: fromCents(adjustedCents + (fee?.cents ?? 0)),
      };
    });
  }
}

