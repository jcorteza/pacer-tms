import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { carrierInvoices, items, orders, shipmentHandoffs, shipmentStops, shipments } from '../schema.js';
import {
  closeDatabase,
  createBuilding,
  createClient,
  createCarrier,
  createItem,
  createShipment,
  createUser,
  createWarehouse,
  db,
  expectPgError,
  resetDatabase,
} from './helpers.js';

beforeEach(resetDatabase);
afterAll(closeDatabase);

describe('shipments', () => {
  it('given a new shipment, when saved, then a unique tracking code is generated', async () => {
    const a = await createShipment();
    const b = await createShipment();
    expect(a.shipment.trackingCode).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.shipment.trackingCode).not.toBe(b.shipment.trackingCode);
  });

  it.each(['orderId', 'itemId', 'deliveryAddressId'] as const)(
    'given no %s, when saved, then it is rejected',
    async (column) => {
      const { shipment } = await createShipment();
      const { id: _id, trackingCode: _t, ...values } = shipment;
      await expectPgError(db.insert(shipments).values({ ...values, [column]: null } as never), '23502');
    },
  );

  it('given no carrier or insurance yet, when saved, then both are null', async () => {
    const { shipment } = await createShipment();
    expect(shipment.carrierId).toBeNull();
    expect(shipment.insuranceCoverage).toBeNull();
  });

  it('given a carrier and coverage, when saved, then they are stored', async () => {
    const carrier = await createCarrier();
    const { shipment } = await createShipment({
      carrierId: carrier.id,
      declaredValue: '5000.00',
      insuranceCoverage: '4000.00',
    });
    expect(shipment.carrierId).toBe(carrier.id);
    expect(shipment.insuranceCoverage).toBe('4000.00');
  });

  it('given a label scan at a warehouse, when recorded, then the scan is stored with a timestamp', async () => {
    const { shipment } = await createShipment();
    const warehouse = await createWarehouse();
    const scanner = await createUser();
    const [scan] = await db
      .insert(shipmentHandoffs)
      .values({ shipmentId: shipment.id, warehouseId: warehouse.id, scannedBy: scanner.id })
      .returning();
    expect(Math.abs(scan.scannedAt.getTime() - Date.now())).toBeLessThan(60_000);
    expect(scan.buildingId).toBeNull();
  });

  it('given a scan inside a building, when recorded, then the building is stored', async () => {
    const { shipment } = await createShipment();
    const warehouse = await createWarehouse();
    const building = await createBuilding(warehouse.id);
    const scanner = await createUser();
    const [scan] = await db
      .insert(shipmentHandoffs)
      .values({ shipmentId: shipment.id, warehouseId: warehouse.id, buildingId: building.id, scannedBy: scanner.id })
      .returning();
    expect(scan.buildingId).toBe(building.id);
  });

  it('given a scan with no warehouse, when recorded, then it is rejected', async () => {
    const { shipment } = await createShipment();
    const scanner = await createUser();
    await expectPgError(
      db.insert(shipmentHandoffs).values({ shipmentId: shipment.id, scannedBy: scanner.id } as never),
      '23502',
    );
  });

  it('given an order with shipments, when the order is deleted, then it is rejected', async () => {
    const { order } = await createShipment();
    await expectPgError(db.delete(orders).where(eq(orders.id, order.id)), '23503');
  });
});

describe('shipments: status, mode, container and count', () => {
  it.each(['pending', 'incoming', 'in transit', 'arrived', 'delayed', 'flagged', 'delivered'] as const)('accepts the status %s', async (status) => {
    const { shipment } = await createShipment({ status });
    expect(shipment.status).toBe(status);
  });

  it('refuses a status that is not known', async () => {
    await expectPgError(createShipment({ status: 'lost' } as never), '23514');
  });

  it.each(['Road FTL', 'Road LTL', 'Reefer', 'Drayage', 'Rail intermodal', 'Ocean FCL', 'Ocean LCL', 'Air'] as const)('accepts the mode %s', async (mode) => {
    const { shipment } = await createShipment({ mode });
    expect(shipment.mode).toBe(mode);
  });

  it('refuses a mode that is not known, and a missing one', async () => {
    await expectPgError(createShipment({ mode: 'Teleport' } as never), '23514');
    const { shipment } = await createShipment();
    const { id: _id, trackingCode: _t, ...values } = shipment;
    await expectPgError(db.insert(shipments).values({ ...values, mode: null } as never), '23502');
  });

  it.each(['box', 'crate', 'pallet', 'alone'] as const)('accepts the container %s on a shipment', async (container) => {
    const { shipment } = await createShipment({ container });
    expect(shipment.container).toBe(container);
  });

  it('refuses a container that is not known, and a count that is not above zero', async () => {
    await expectPgError(createShipment({ container: 'barrel' } as never), '23514');
    await expectPgError(createShipment({ itemCount: 0 }), '23514');
  });
});

describe('items: container', () => {
  it.each(['box', 'crate', 'pallet', 'alone'] as const)('accepts the container %s', async (container) => {
    const client = await createClient();
    expect((await createItem(client.id, { container })).container).toBe(container);
  });

  it('refuses a container that is not known, and a missing one', async () => {
    const client = await createClient();
    await expectPgError(createItem(client.id, { container: 'barrel' } as never), '23514');
    const item = await createItem(client.id);
    const { id: _id, ...values } = item;
    await expectPgError(db.insert(items).values({ ...values, container: null } as never), '23502');
  });
});

describe('shipments: carrier invoice', () => {
  const invoiceOf = async (carrierId: number) =>
    (
      await db
        .insert(carrierInvoices)
        .values({ receivedAt: new Date(), deadline: new Date(), carrierId, invoiceNumber: 'N-1', amount: '100.00', status: 'unprocessed', url: 'file' })
        .returning()
    )[0];

  it("accepts an invoice from the shipment's own carrier", async () => {
    const carrier = await createCarrier();
    const invoice = await invoiceOf(carrier.id);
    const { shipment } = await createShipment({ carrierId: carrier.id, carrierInvoiceId: invoice.id });
    expect(shipment.carrierInvoiceId).toBe(invoice.id);
  });

  it("refuses another carrier's invoice, and an invoice with no carrier on the shipment", async () => {
    const mine = await createCarrier();
    const other = await createCarrier({ name: 'Other' });
    const invoice = await invoiceOf(other.id);
    await expectPgError(createShipment({ carrierId: mine.id, carrierInvoiceId: invoice.id }), '23503');
    await expectPgError(createShipment({ carrierInvoiceId: invoice.id }), '23514');
  });
});

describe('shipment stops', () => {
  const stop = (shipmentId: number, position: number, over: Partial<typeof shipmentStops.$inferInsert> = {}) => ({
    shipmentId,
    position,
    label: 'Portland rail ramp',
    latitude: '45.5152',
    longitude: '-122.6784',
    ...over,
  });

  it('keeps a shipment its stops in order, each with a label and coordinates', async () => {
    const { shipment } = await createShipment();
    await db.insert(shipmentStops).values([stop(shipment.id, 1), stop(shipment.id, 2, { label: 'Spokane yard' })]);

    const rows = await db.select().from(shipmentStops).where(eq(shipmentStops.shipmentId, shipment.id));

    expect(rows.map((row) => row.label).sort()).toEqual(['Portland rail ramp', 'Spokane yard']);
  });

  it('refuses two stops in the same position of one shipment', async () => {
    const { shipment } = await createShipment();
    await db.insert(shipmentStops).values(stop(shipment.id, 1));
    await expectPgError(db.insert(shipmentStops).values(stop(shipment.id, 1, { label: 'Again' })), '23505');
  });

  it.each([
    ['a latitude above 90', { latitude: '91' }],
    ['a longitude below -180', { longitude: '-181' }],
    ['a position below 1', { position: 0 }],
  ])('refuses %s', async (_case, over) => {
    const { shipment } = await createShipment();
    await expectPgError(db.insert(shipmentStops).values(stop(shipment.id, 1, over)), '23514');
  });

  it('refuses a stop with no label', async () => {
    const { shipment } = await createShipment();
    await expectPgError(db.insert(shipmentStops).values(stop(shipment.id, 1, { label: undefined } as never)), '23502');
  });
});

describe('shipments: pickup warehouse', () => {
  it('may name the warehouse the shipment is picked up from, or none', async () => {
    const warehouse = await createWarehouse();
    expect((await createShipment({ pickupWarehouseId: warehouse.id })).shipment.pickupWarehouseId).toBe(warehouse.id);
    expect((await createShipment()).shipment.pickupWarehouseId).toBeNull();
  });
});
