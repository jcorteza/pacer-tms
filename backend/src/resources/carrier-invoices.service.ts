import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDrizzle } from '@nestjs/drizzle';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import { TTL } from '../common/cache/policy.js';
import { cache } from '../common/cache/ttl-cache.js';
import type { CrudConfig, SoftDeletable } from '../common/crud/crud.config.js';
import { CrudService } from '../common/crud/crud.service.js';
import type { Db } from '../db/db.js';
import { carrierInvoices, carriers, shipments } from '../db/schema.js';
import { StatusChangeLogService } from '../status-change-log/status-change-log.service.js';
import { toCents } from './invoice-money.js';
import { contactOf } from './invoices.service.js';
import type { CarrierInvoiceChanges, NewCarrierInvoice } from './invoices.schemas.js';
import { shipmentCode } from './record-codes.js';

/** What `CrudService` needs for the writes it does for incoming invoices. Shipments show the number, so they are cleared too. */
export const CARRIER_INVOICES: CrudConfig = {
  entityType: 'carrier-invoice',
  table: carrierInvoices as SoftDeletable,
  pageSize: 10,
  alsoClears: ['shipment', 'invoice'],
};

@Injectable()
export class CarrierInvoicesService {
  constructor(
    @InjectDrizzle() private readonly db: Db,
    @Inject(CrudService) private readonly crud: CrudService,
    @Inject(StatusChangeLogService) private readonly auditLog: StatusChangeLogService,
  ) {}

  /** Records an invoice a carrier sent, as it was typed from their file: unprocessed, received now. */
  async create(userId: string, { carrierId, invoiceNumber, amount, deadline }: NewCarrierInvoice) {
    const id = await this.db.transaction(async (tx) => {
      const [carrier] = await tx.select({ id: carriers.id }).from(carriers).where(and(eq(carriers.id, carrierId), isNull(carriers.deletedAt)));
      if (!carrier) throw new BadRequestException('That carrier does not exist');
      const [sent] = await tx
        .select({ id: carrierInvoices.id })
        .from(carrierInvoices)
        .where(and(eq(carrierInvoices.carrierId, carrierId), sql`lower(${carrierInvoices.invoiceNumber}) = lower(${invoiceNumber})`, isNull(carrierInvoices.deletedAt)));
      if (sent) throw new ConflictException('That carrier has already sent an invoice with this number');

      const [created] = await tx
        .insert(carrierInvoices)
        .values({ carrierId, invoiceNumber, amount: amount.toFixed(2), deadline, receivedAt: new Date(), status: 'unprocessed' })
        .returning({ id: carrierInvoices.id });
      await this.auditLog.record(tx, { entityType: 'carrier-invoice', entityId: String(created.id), action: 'create', userId, description: `Recorded invoice ${invoiceNumber}` });
      return created.id;
    });
    for (const group of [CARRIER_INVOICES.entityType, ...CARRIER_INVOICES.alsoClears!]) cache.clear(group);
    return this.get(id);
  }

  /** The invoice with the carrier, its accounting contact and the shipments it bills. Cached, with its status read as it is now. */
  async get(id: number) {
    const core = await cache.getOrLoad('carrier-invoice', `one:${id}`, TTL.reference, () => this.loadOne(id));
    if (!core) throw new NotFoundException();
    const [{ status }] = await this.db.select({ status: carrierInvoices.status }).from(carrierInvoices).where(eq(carrierInvoices.id, id));
    return { ...core, status, overdue: status !== 'paid' && new Date() > new Date(core.deadline) };
  }

  /** Changes the status, amount or deadline. A new amount needs a reason, which only the audit log keeps. */
  async update(userId: string, id: number, { reason, ...changes }: CarrierInvoiceChanges) {
    const [current] = await this.db.select({ amount: carrierInvoices.amount }).from(carrierInvoices).where(and(eq(carrierInvoices.id, id), isNull(carrierInvoices.deletedAt)));
    if (!current) throw new NotFoundException();
    const amountChanged = changes.amount !== undefined && Math.round(changes.amount * 100) !== toCents(current.amount);
    if (amountChanged && !reason) throw new BadRequestException('A reason is needed to correct the amount');

    await this.crud.update(CARRIER_INVOICES, userId, id, { ...changes, ...(changes.amount !== undefined && { amount: changes.amount.toFixed(2) }) }, reason);
    return this.get(id);
  }

  private async loadOne(id: number) {
    const [row] = await this.db
      .select({
        id: carrierInvoices.id,
        invoiceNumber: carrierInvoices.invoiceNumber,
        carrierId: carriers.id,
        carrier: carriers.name,
        accountingName: carriers.accountingContactName,
        accountingEmail: carriers.accountingContactEmail,
        accountingPhone: carriers.accountingContactPhone,
        contactName: carriers.contactName,
        contactEmail: carriers.contactEmail,
        contactPhone: carriers.contactPhone,
        amount: carrierInvoices.amount,
        receivedAt: carrierInvoices.receivedAt,
        deadline: carrierInvoices.deadline,
        url: carrierInvoices.url,
        notes: carrierInvoices.notes,
      })
      .from(carrierInvoices)
      .innerJoin(carriers, eq(carrierInvoices.carrierId, carriers.id))
      .where(and(eq(carrierInvoices.id, id), isNull(carrierInvoices.deletedAt)));
    if (!row) return undefined;

    const billed = await this.db
      .select({ id: shipments.id, orderId: shipments.orderId })
      .from(shipments)
      .where(and(eq(shipments.carrierInvoiceId, id), isNull(shipments.deletedAt)))
      .orderBy(asc(shipments.orderId), asc(shipments.id));
    return {
      id: row.id,
      kind: 'incoming' as const,
      invoiceNumber: row.invoiceNumber,
      carrier: { id: row.carrierId, name: row.carrier },
      accountingContact: contactOf(
        row.accountingName && row.accountingEmail && row.accountingPhone
          ? { name: row.accountingName, email: row.accountingEmail, phone: row.accountingPhone }
          : null,
        { name: row.contactName, email: row.contactEmail, phone: row.contactPhone },
      ),
      amount: row.amount,
      receivedAt: row.receivedAt,
      deadline: row.deadline,
      url: row.url,
      notes: row.notes,
      shipments: billed.map((s) => ({ id: s.id, code: shipmentCode(s.orderId, s.id) })),
    };
  }
}
