import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { carrierInvoices, clients, documents, invoices, shipments, statusChangeLog } from '../schema.js';
import {
  closeDatabase,
  createCarrier,
  createClient,
  createOrder,
  createShipment,
  createUser,
  db,
  expectPgError,
  resetDatabase,
} from './helpers.js';

beforeEach(resetDatabase);
afterAll(closeDatabase);

describe('documents', () => {
  const save = (values: Record<string, unknown>) => db.insert(documents).values(values as never).returning();

  it('given a carrier insurance document, when only the carrier is set, then it is accepted with no file and a created date', async () => {
    const carrier = await createCarrier();

    const [doc] = await save({ type: 'carrier insurance', carrierId: carrier.id, status: 'requested' });

    expect(doc).toMatchObject({ clientId: null, orderId: null, shipmentId: null, url: null });
    expect(doc.createdAt).toBeInstanceOf(Date);
  });

  it('given a shipping label, when client, order and shipment are set, then it is accepted', async () => {
    const { shipment, client, order } = await createShipment();

    const [doc] = await save({
      type: 'shipping label',
      clientId: client.id,
      orderId: order.id,
      shipmentId: shipment.id,
      url: 's3://pacer/labels/1.pdf',
      status: 'on file',
    });

    expect(doc.shipmentId).toBe(shipment.id);
  });

  it.each(['bill of lading', 'proof of delivery', 'carrier insurance'])('given a %s with no carrier, then it is rejected', async (type) => {
    const client = await createClient();

    await expectPgError(save({ type, clientId: client.id, status: 'requested' }), '23514');
  });

  it.each(['shipping label', 'packing list', 'custom paperwork'])('given a %s with no client, then it is rejected', async (type) => {
    const carrier = await createCarrier();

    await expectPgError(save({ type, carrierId: carrier.id, status: 'requested' }), '23514');
  });

  it.each([
    ['an unknown type', { type: 'customs declaration' }],
    ['an unknown status', { status: 'processed' }],
  ])('given %s, then it is rejected', async (_case, change) => {
    const carrier = await createCarrier();

    await expectPgError(save({ type: 'carrier insurance', carrierId: carrier.id, status: 'requested', ...change }), '23514');
  });

  it('given a shipment that does not exist, when a document references it, then it is rejected', async () => {
    const carrier = await createCarrier();

    await expectPgError(save({ type: 'bill of lading', carrierId: carrier.id, shipmentId: 999, status: 'requested' }), '23503');
  });
});

describe('invoices', () => {
  it('given an order and client, when an invoice is created, then it is accepted; without an order it is rejected', async () => {
    const client = await createClient();
    const order = await createOrder(client.id);
    await db.insert(invoices).values({ clientId: client.id, orderId: order.id, amount: '1200.50', status: 'created' });
    await expectPgError(
      db.insert(invoices).values({ clientId: client.id, amount: '1.00', status: 'created' } as never),
      '23502',
    );
  });

  it('given a client with orders, when the client is deleted, then it is rejected', async () => {
    const client = await createClient();
    await createOrder(client.id);
    await expectPgError(db.delete(clients).where(eq(clients.id, client.id)), '23503');
  });
});

describe('carrier invoices', () => {
  async function createCarrierInvoice(carrierId: number) {
    const [row] = await db
      .insert(carrierInvoices)
      .values({
        receivedAt: new Date(),
        deadline: new Date('2027-02-01T00:00:00Z'),
        carrierId,
        invoiceNumber: 'INV-1',
        amount: '900.00',
        status: 'unprocessed',
        url: 'https://files.test/ci.pdf',
      })
      .returning();
    return row;
  }

  it('given one carrier invoice, when two shipments are billed by it, then both reference that invoice', async () => {
    const carrier = await createCarrier();
    const invoice = await createCarrierInvoice(carrier.id);
    // An invoice can only bill the shipments of its own carrier.
    const [a, b] = [await createShipment({ carrierId: carrier.id }), await createShipment({ carrierId: carrier.id })];
    await db
      .update(shipments)
      .set({ carrierInvoiceId: invoice.id })
      .where(inArray(shipments.id, [a.shipment.id, b.shipment.id]));
    const billed = await db.select().from(shipments).where(eq(shipments.carrierInvoiceId, invoice.id));
    expect(billed).toHaveLength(2);
  });

  it('given a shipment not yet invoiced, when saved, then carrier_invoice_id is null', async () => {
    expect((await createShipment()).shipment.carrierInvoiceId).toBeNull();
  });

  it('given a carrier invoice that does not exist, when a shipment references it, then it is rejected', async () => {
    await expectPgError(createShipment({ carrierId: (await createCarrier()).id, carrierInvoiceId: 999 }), '23503');
  });

  it('given a carrier that does not exist, when an invoice references it, then it is rejected', async () => {
    await expectPgError(createCarrierInvoice(999), '23503');
  });
});

describe('status change log', () => {
  it('given any entity type, when a change is logged by a user, then it is stored', async () => {
    const user = await createUser();
    for (const entityType of ['item', 'shipment', 'order']) {
      await db.insert(statusChangeLog).values({
        entityType,
        entityId: '1',
        action: 'update',
        description: 'status -> flagged',
        userId: user.id,
      });
    }
    expect(await db.select().from(statusChangeLog)).toHaveLength(3);
  });

  it('given no user, when a change is logged, then it is rejected', async () => {
    await expectPgError(
      db
        .insert(statusChangeLog)
        .values({ entityType: 'order', entityId: '1', action: 'create', description: 'd' } as never),
      '23502',
    );
  });
});
