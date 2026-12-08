import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { orderItems, orders } from '../schema.js';
import type { OrderStatus } from '../schema/orders.js';
import {
  closeDatabase,
  createClient,
  createItem,
  createOrder,
  createOrderItem,
  createShippingAddress,
  db,
  expectPgError,
  resetDatabase,
} from './helpers.js';

beforeEach(resetDatabase);
afterAll(closeDatabase);

describe('orders', () => {
  const valid = async () => {
    const client = await createClient();
    const address = await createShippingAddress(client.id);
    return { clientId: client.id, deliveryAddressId: address.id, status: 'open' as OrderStatus, requestedDeliveryAt: new Date('2027-01-10T12:00:00Z') };
  };

  it('given only what is required, when saved, then the client reference, estimate, fulfilled and closed dates and note are empty', async () => {
    const [order] = await db.insert(orders).values(await valid()).returning();

    expect(order).toMatchObject({ clientReference: null, estimatedDeliveryAt: null, fulfilledAt: null, closedAt: null, notes: null });
  });

  it("given another client's address, when saved, then it is rejected", async () => {
    const other = await createClient();
    const theirs = await createShippingAddress(other.id);

    await expectPgError(db.insert(orders).values({ ...(await valid()), deliveryAddressId: theirs.id }), '23503');
  });

  it.each(['clientId', 'deliveryAddressId', 'requestedDeliveryAt'])('given no %s, when saved, then it is rejected', async (field) => {
    await expectPgError(db.insert(orders).values({ ...(await valid()), [field]: undefined } as never), '23502');
  });

  it('given a status that does not exist, when saved, then it is rejected', async () => {
    await expectPgError(db.insert(orders).values({ ...(await valid()), status: 'delayed' as never }), '23514');
  });

  it.each<OrderStatus>(['open', 'in progress', 'closed', 'fulfilled', 'flagged'])('given the %s status, when saved, then it is accepted', async (status) => {
    const [order] = await db.insert(orders).values({ ...(await valid()), status }).returning();

    expect(order.status).toBe(status);
  });

  it('given an order, when a client reference is left blank, then orders for one client may share none', async () => {
    const client = await createClient();
    await createOrder(client.id);
    await createOrder(client.id);

    expect(await db.select().from(orders)).toHaveLength(2);
  });
});

describe('order items', () => {
  async function setup() {
    const client = await createClient();
    return { order: await createOrder(client.id), item: await createItem(client.id) };
  }

  it('given an order and an item, when a quantity is saved, then it is stored', async () => {
    const { order, item } = await setup();

    expect(await createOrderItem(order.id, item.id, 24)).toMatchObject({ orderId: order.id, itemId: item.id, quantity: 24 });
  });

  it('given an item already on the order, when it is added again, then it is rejected', async () => {
    const { order, item } = await setup();
    await createOrderItem(order.id, item.id, 1);

    await expectPgError(createOrderItem(order.id, item.id, 2), '23505');
  });

  it.each([0, -3])('given a quantity of %s, when saved, then it is rejected', async (quantity) => {
    const { order, item } = await setup();

    await expectPgError(db.insert(orderItems).values({ orderId: order.id, itemId: item.id, quantity }), '23514');
  });

  it('given an order or item that does not exist, when saved, then it is rejected', async () => {
    const { order, item } = await setup();

    await expectPgError(createOrderItem(999, item.id), '23503');
    await expectPgError(createOrderItem(order.id, 999), '23503');
  });
});
