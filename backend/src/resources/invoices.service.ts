import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, desc, eq, isNull, like, sql } from 'drizzle-orm';
import { TTL } from '../common/cache/policy.js';
import { cache } from '../common/cache/ttl-cache.js';
import type { CrudConfig, SoftDeletable } from '../common/crud/crud.config.js';
import { CrudService } from '../common/crud/crud.service.js';
import type { Db } from '../db/db.js';
import { clients, invoiceAdjustments, invoiceCommunications, invoices, orders, users } from '../db/schema.js';
import { StatusChangeLogService } from '../status-change-log/status-change-log.service.js';
import { BillingSettingsService } from './billing-settings.service.js';
import { carrierCostsOf } from './carrier-cost.js';
import { DAY_MS, fromCents, lateFeeOf, toCents, withMarkup } from './invoice-money.js';
import type { InvoiceChanges, NewAdjustment, NewCommunication } from './invoices.schemas.js';
import { orderCode } from './record-codes.js';

/** What `CrudService` needs for the writes it does for outgoing invoices: the list, the change and the delete with a reason. */
export const INVOICES: CrudConfig = { entityType: 'invoice', table: invoices as SoftDeletable, pageSize: 10 };

/** The cache group of an outgoing invoice's details. */
export const INVOICE_CACHE = 'invoice';

/** Who to write to: the accounting contact, or failing that the contact person. */
export const contactOf = (accounting: { name: string; email: string; phone: string } | null, person: { name: string; email: string; phone: string }) =>
  accounting ? { ...accounting, source: 'accounting' as const } : { ...person, source: 'contact person' as const };

@Injectable()
export class InvoicesService {
  constructor(
    @InjectDrizzle() private readonly db: Db,
    @Inject(CrudService) private readonly crud: CrudService,
    @Inject(BillingSettingsService) private readonly billing: BillingSettingsService,
    @Inject(StatusChangeLogService) private readonly auditLog: StatusChangeLogService,
  ) {}

  /**
   * An invoice for the order: its share of the carriers' cost with the markup of the day, as a draft due in 30
   * days. Refused for an order with nothing billed to it yet, or one that has an invoice.
   */
  async create(userId: string, orderId: number) {
    const now = new Date();
    const { markupPercent } = await this.billing.get();
    const id = await this.db.transaction(async (tx) => {
      // Takes turns, so two invoices made together can't take the same number or the same order.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('invoices'))`);
      const [order] = await tx.select({ clientId: orders.clientId }).from(orders).where(and(eq(orders.id, orderId), isNull(orders.deletedAt)));
      if (!order) throw new NotFoundException('That order does not exist');
      const [existing] = await tx.select({ id: invoices.id }).from(invoices).where(and(eq(invoices.orderId, orderId), isNull(invoices.deletedAt)));
      if (existing) throw new ConflictException('This order already has an invoice');
      const cost = (await carrierCostsOf(tx, [orderId])).get(orderId);
      if (cost === undefined) throw new BadRequestException('This order has no carrier invoice to bill from yet');

      const number = await this.nextNumber(now);
      const [created] = await tx
        .insert(invoices)
        .values({
          number,
          createdAt: now,
          deadline: new Date(now.getTime() + 30 * DAY_MS),
          clientId: order.clientId,
          orderId,
          amount: fromCents(withMarkup(cost, markupPercent)),
          markupPercent,
          status: 'drafted',
        })
        .returning({ id: invoices.id });
      await this.auditLog.record(tx, { entityType: 'invoice', entityId: String(created.id), action: 'create', userId, description: `Created invoice ${number}` });
      return created.id;
    });
    cache.clear(INVOICE_CACHE);
    return this.get(id);
  }

  /** The invoice in full. Its details are cached; its status, and what depends on the time and the settings, are worked out now. */
  async get(id: number) {
    const core = await cache.getOrLoad(INVOICE_CACHE, `one:${id}`, TTL.reference, () => this.loadOne(id));
    if (!core) throw new NotFoundException();
    const [{ status }] = await this.db.select({ status: invoices.status }).from(invoices).where(eq(invoices.id, id));
    const { lateFeeMonthlyPercent } = await this.billing.get();

    const adjustedCents = toCents(core.amount) + toCents(core.adjustmentsTotal);
    const paid = status === 'paid';
    const now = new Date();
    const deadline = new Date(core.deadline);
    const lateFee = lateFeeOf(adjustedCents, deadline, now, lateFeeMonthlyPercent, paid);
    return {
      ...core,
      status,
      adjustedTotal: fromCents(adjustedCents),
      lateFee: lateFee && { months: lateFee.months, percent: lateFee.percent, amount: lateFee.amount },
      totalDue: fromCents(adjustedCents + (lateFee?.cents ?? 0)),
      overdue: !paid && now > deadline,
    };
  }

  /** A new status and a later deadline. Notes when it was sent and when it was paid, the first time each. */
  async update(userId: string, id: number, changes: InvoiceChanges) {
    const [current] = await this.db
      .select({ deadline: invoices.deadline, sentAt: invoices.sentAt, paidAt: invoices.paidAt })
      .from(invoices)
      .where(and(eq(invoices.id, id), isNull(invoices.deletedAt)));
    if (!current) throw new NotFoundException();
    if (changes.deadline && changes.deadline <= current.deadline) throw new BadRequestException('The new deadline must be after the current one');

    const now = new Date();
    await this.crud.update(INVOICES, userId, id, {
      ...changes,
      ...(changes.status === 'sent' && !current.sentAt && { sentAt: now }),
      ...(changes.status === 'paid' && !current.paidAt && { paidAt: now }),
    });
    return this.get(id);
  }

  async addAdjustment(userId: string, id: number, { kind, description, amount }: NewAdjustment) {
    await this.db.transaction(async (tx) => {
      await this.requireInvoice(tx, id);
      await tx.insert(invoiceAdjustments).values({ invoiceId: id, kind, description, amount: amount.toFixed(2) });
      await this.auditLog.record(tx, { entityType: 'invoice', entityId: String(id), action: 'update', userId, description: `Added a ${kind}: ${description}` });
    });
    cache.clear(INVOICE_CACHE);
    return this.get(id);
  }

  async removeAdjustment(userId: string, id: number, adjustmentId: number) {
    await this.db.transaction(async (tx) => {
      await this.requireInvoice(tx, id);
      const removed = await tx
        .delete(invoiceAdjustments)
        .where(and(eq(invoiceAdjustments.id, adjustmentId), eq(invoiceAdjustments.invoiceId, id)))
        .returning({ description: invoiceAdjustments.description });
      if (removed.length === 0) throw new NotFoundException();
      await this.auditLog.record(tx, { entityType: 'invoice', entityId: String(id), action: 'update', userId, description: `Removed the adjustment: ${removed[0].description}` });
    });
    cache.clear(INVOICE_CACHE);
    return this.get(id);
  }

  async addCommunication(userId: string, id: number, { channel, occurredAt, description }: NewCommunication) {
    await this.db.transaction(async (tx) => {
      await this.requireInvoice(tx, id);
      await tx.insert(invoiceCommunications).values({ invoiceId: id, channel, occurredAt, description, userId });
      await this.auditLog.record(tx, { entityType: 'invoice', entityId: String(id), action: 'update', userId, description: `Logged a ${channel.toLowerCase()} communication` });
    });
    cache.clear(INVOICE_CACHE);
    return this.get(id);
  }

  private async requireInvoice(tx: Pick<Db, 'select'>, id: number) {
    const [found] = await tx.select({ id: invoices.id }).from(invoices).where(and(eq(invoices.id, id), isNull(invoices.deletedAt)));
    if (!found) throw new NotFoundException();
  }

  /** LF-<year>-<number>: one past the latest of the year, deleted invoices included so a number is never reused. */
  private async nextNumber(now: Date) {
    const prefix = `LF-${now.getUTCFullYear()}-`;
    const [latest] = await this.db.select({ number: invoices.number }).from(invoices).where(like(invoices.number, `${prefix}%`)).orderBy(desc(invoices.number)).limit(1);
    const next = latest ? Number(latest.number.slice(prefix.length)) + 1 : 1;
    return `${prefix}${String(next).padStart(4, '0')}`;
  }

  /** Everything about the invoice that doesn't depend on the clock or its status. */
  private async loadOne(id: number) {
    const [row] = await this.db
      .select({
        id: invoices.id,
        number: invoices.number,
        orderId: invoices.orderId,
        clientId: clients.id,
        client: clients.name,
        billingContact: clients.billingContact,
        shippingContact: clients.shippingContact,
        amount: invoices.amount,
        markupPercent: invoices.markupPercent,
        createdAt: invoices.createdAt,
        deadline: invoices.deadline,
        sentAt: invoices.sentAt,
        paidAt: invoices.paidAt,
        notes: invoices.notes,
      })
      .from(invoices)
      .innerJoin(clients, eq(invoices.clientId, clients.id))
      .where(and(eq(invoices.id, id), isNull(invoices.deletedAt)));
    if (!row) return undefined;

    const [adjustments, communications, cost] = await Promise.all([
      this.db
        .select({ id: invoiceAdjustments.id, kind: invoiceAdjustments.kind, description: invoiceAdjustments.description, amount: invoiceAdjustments.amount })
        .from(invoiceAdjustments)
        .where(eq(invoiceAdjustments.invoiceId, id))
        .orderBy(asc(invoiceAdjustments.id)),
      this.db
        .select({
          id: invoiceCommunications.id,
          channel: invoiceCommunications.channel,
          occurredAt: invoiceCommunications.occurredAt,
          description: invoiceCommunications.description,
          by: sql<string>`${users.firstName} || ' ' || ${users.lastName}`,
        })
        .from(invoiceCommunications)
        .innerJoin(users, eq(invoiceCommunications.userId, users.id))
        .where(eq(invoiceCommunications.invoiceId, id))
        .orderBy(desc(invoiceCommunications.occurredAt), desc(invoiceCommunications.id)),
      carrierCostsOf(this.db, [row.orderId]),
    ]);
    const net = adjustments.reduce((sum, a) => sum + (a.kind === 'charge' ? 1 : -1) * toCents(a.amount), 0);
    const { billingContact, shippingContact, clientId, client, orderId, ...rest } = row;
    return {
      ...rest,
      kind: 'outgoing' as const,
      client: { id: clientId, name: client },
      order: { id: orderId, code: orderCode(orderId) },
      accountingContact: contactOf(billingContact, shippingContact),
      carrierCost: cost.has(orderId) ? fromCents(cost.get(orderId)!) : null,
      adjustments,
      adjustmentsTotal: fromCents(net),
      communications,
    };
  }
}
