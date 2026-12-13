import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { billingSettings, carrierInvoices, carriers, invoiceAdjustments, invoiceCommunications, invoices } from '../schema.js';
import {
  closeDatabase,
  createCarrier,
  createCarrierInvoice,
  createClient,
  createInvoiceFor,
  createOrder,
  createUser,
  db,
  expectPgError,
  resetDatabase,
} from './helpers.js';

beforeEach(resetDatabase);
afterAll(closeDatabase);

async function anOrder() {
  const client = await createClient();
  return createOrder(client.id);
}

describe('outgoing invoices', () => {
  it.each(['drafted', 'finalized', 'sent', 'blocked', 'flagged', 'partial payment received', 'disputed', 'paid'] as const)('accepts the status %s', async (status) => {
    expect((await createInvoiceFor(await anOrder(), { status })).status).toBe(status);
  });

  it.each(['created', 'payment received', 'unprocessed'])('refuses the status %s', async (status) => {
    await expectPgError(createInvoiceFor(await anOrder(), { status } as never), '23514');
  });

  it.each(['number', 'deadline', 'markupPercent'] as const)('needs a %s', async (column) => {
    await expectPgError(createInvoiceFor(await anOrder(), { [column]: null } as never), '23502');
  });

  it('keeps its file link optional, and refuses a negative amount or markup', async () => {
    const order = await anOrder();
    expect((await createInvoiceFor(order)).url).toBeNull();
    await expectPgError(createInvoiceFor(await anOrder(), { amount: '-1.00' }), '23514');
    await expectPgError(createInvoiceFor(await anOrder(), { markupPercent: '-5' }), '23514');
  });

  it('refuses a number another invoice has', async () => {
    await createInvoiceFor(await anOrder(), { number: 'LF-2026-0001' });
    await expectPgError(createInvoiceFor(await anOrder(), { number: 'LF-2026-0001' }), '23505');
  });

  it('allows one live invoice an order, and a new one once the old one is deleted', async () => {
    const order = await anOrder();
    const first = await createInvoiceFor(order);
    await expectPgError(createInvoiceFor(order), '23505');

    await db.update(invoices).set({ deletedAt: new Date() }).where(eq(invoices.id, first.id));

    expect(await createInvoiceFor(order)).toMatchObject({ orderId: order.id });
  });
});

describe('invoice adjustments', () => {
  const adjust = (invoiceId: number, over: Partial<typeof invoiceAdjustments.$inferInsert> = {}) =>
    db.insert(invoiceAdjustments).values({ invoiceId, kind: 'charge', description: 'Detention fee', amount: '150.00', ...over }).returning();

  it('belongs to an invoice, and is a charge or a discount with a description and an amount', async () => {
    const invoice = await createInvoiceFor(await anOrder());

    expect((await adjust(invoice.id))[0]).toMatchObject({ kind: 'charge', amount: '150.00' });
    expect((await adjust(invoice.id, { kind: 'discount', description: 'Volume discount', amount: '50.00' }))[0].kind).toBe('discount');
  });

  it.each([
    ['an unknown kind', { kind: 'refund' }, '23514'],
    ['no description', { description: null }, '23502'],
    ['an amount of zero', { amount: '0' }, '23514'],
    ['a negative amount', { amount: '-5.00' }, '23514'],
  ])('refuses %s', async (_case, over, code) => {
    const invoice = await createInvoiceFor(await anOrder());

    await expectPgError(adjust(invoice.id, over as never), code as '23514' | '23502');
  });

  it('refuses one for an invoice that does not exist', async () => {
    await expectPgError(adjust(999), '23503');
  });
});

describe('invoice communications', () => {
  async function log(over: Partial<typeof invoiceCommunications.$inferInsert> = {}) {
    const invoice = await createInvoiceFor(await anOrder());
    const user = await createUser();
    return db
      .insert(invoiceCommunications)
      .values({ invoiceId: invoice.id, channel: 'Email', occurredAt: new Date(), description: 'Asked for a PO number.', userId: user.id, ...over })
      .returning();
  }

  it.each(['Email', 'Phone', 'In person'] as const)('accepts the channel %s', async (channel) => {
    expect((await log({ channel }))[0].channel).toBe(channel);
  });

  it('refuses an unknown channel, one that was a portal, a missing description and a missing invoice', async () => {
    await expectPgError(log({ channel: 'Carrier pigeon' } as never), '23514');
    await expectPgError(log({ channel: 'Portal message' } as never), '23514');
    await expectPgError(log({ description: null } as never), '23502');
    await expectPgError(log({ invoiceId: 999 }), '23503');
  });
});

describe('incoming invoices', () => {
  it.each(['unprocessed', 'blocked', 'flagged', 'validated', 'disputed', 'paid'] as const)('accepts the status %s', async (status) => {
    expect((await createCarrierInvoice((await createCarrier()).id, { status })).status).toBe(status);
  });

  it.each(['received', 'processed', 'drafted'])('refuses the status %s', async (status) => {
    await expectPgError(createCarrierInvoice((await createCarrier()).id, { status } as never), '23514');
  });

  it('keeps its file link optional, and refuses a negative amount', async () => {
    const carrier = await createCarrier();
    expect((await createCarrierInvoice(carrier.id)).url).toBeNull();
    await expectPgError(createCarrierInvoice(carrier.id, { amount: '-1.00' }), '23514');
  });

  it('refuses the same number twice from one carrier, ignoring case, but not from two carriers', async () => {
    const [a, b] = [await createCarrier(), await createCarrier({ name: 'Other' })];
    await createCarrierInvoice(a.id, { invoiceNumber: 'NL-88213' });

    await expectPgError(createCarrierInvoice(a.id, { invoiceNumber: 'nl-88213' }), '23505');
    expect(await createCarrierInvoice(b.id, { invoiceNumber: 'NL-88213' })).toMatchObject({ carrierId: b.id });
  });

  it('lets a deleted invoice’s number be sent again', async () => {
    const carrier = await createCarrier();
    const old = await createCarrierInvoice(carrier.id, { invoiceNumber: 'NL-1' });
    await db.update(carrierInvoices).set({ deletedAt: new Date() }).where(eq(carrierInvoices.id, old.id));

    expect(await createCarrierInvoice(carrier.id, { invoiceNumber: 'NL-1' })).toMatchObject({ invoiceNumber: 'NL-1' });
  });
});

describe('carrier accounting contact', () => {
  it('is optional, but all of its three fields or none', async () => {
    expect(await createCarrier()).toMatchObject({ accountingContactName: null, accountingContactEmail: null, accountingContactPhone: null });
    expect(
      await createCarrier({ name: 'With', accountingContactName: 'Alicia Brandt', accountingContactEmail: 'ap@northline.example', accountingContactPhone: '(555) 014-2290' }),
    ).toMatchObject({ accountingContactName: 'Alicia Brandt' });

    await expectPgError(createCarrier({ name: 'Half', accountingContactName: 'Alicia Brandt' }), '23514');
    await expectPgError(createCarrier({ name: 'Half 2', accountingContactEmail: 'ap@northline.example', accountingContactPhone: '555' }), '23514');
  });

  it('can be cleared together', async () => {
    const carrier = await createCarrier({ accountingContactName: 'A', accountingContactEmail: 'a@b.test', accountingContactPhone: '555' });

    await db.update(carriers).set({ accountingContactName: null, accountingContactEmail: null, accountingContactPhone: null }).where(eq(carriers.id, carrier.id));

    expect((await db.select().from(carriers).where(eq(carriers.id, carrier.id)))[0].accountingContactName).toBeNull();
  });
});

describe('billing settings', () => {
  it('holds the markup and the monthly late fee, never negative', async () => {
    const [row] = await db.insert(billingSettings).values({ id: 1, markupPercent: '20.00', lateFeeMonthlyPercent: '1.50' }).returning();
    expect(row).toMatchObject({ id: 1, markupPercent: '20.00', lateFeeMonthlyPercent: '1.50' });
    await expectPgError(db.update(billingSettings).set({ markupPercent: '-1' }).where(eq(billingSettings.id, 1)), '23514');
    await expectPgError(db.update(billingSettings).set({ lateFeeMonthlyPercent: '-0.5' }).where(eq(billingSettings.id, 1)), '23514');
  });

  it('is one row for the company', async () => {
    await db.insert(billingSettings).values({ id: 1, markupPercent: '20.00', lateFeeMonthlyPercent: '1.50' });

    await expectPgError(db.insert(billingSettings).values({ id: 2, markupPercent: '10.00', lateFeeMonthlyPercent: '1.00' }), '23514');
    await expectPgError(db.insert(billingSettings).values({ id: 1, markupPercent: '10.00', lateFeeMonthlyPercent: '1.00' }), '23505');
  });
});
