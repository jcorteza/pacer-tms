import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { clients } from '../schema.js';
import { closeDatabase, createClient, db, expectPgError, resetDatabase } from './helpers.js';

beforeEach(resetDatabase);
afterAll(closeDatabase);

describe('clients', () => {
  it('given a client name, when the client is saved, then the name is stored', async () => {
    expect((await createClient({ name: 'Acme Pipe Co' })).name).toBe('Acme Pipe Co');
  });

  const valid = {
    name: 'Acme Pipe Co',
    address: '1 Billing St',
    city: 'Reno',
    state: 'NV',
    zip: '89502',
    billingContact: { name: 'Bill', email: 'bill@c.test', phone: '555-0100' },
    shippingContact: { name: 'Ship', email: 'ship@c.test', phone: '555-0101' },
  };

  it.each(['name', 'address', 'city', 'state', 'zip'])('given no %s, when the client is saved, then it is rejected', async (field) => {
    await expectPgError(db.insert(clients).values({ ...valid, [field]: undefined } as never), '23502');
  });

  it('given no accounting contact, when the client is saved, then it is accepted', async () => {
    const [saved] = await db.insert(clients).values({ ...valid, billingContact: null }).returning();

    expect(saved.billingContact).toBeNull();
  });

  it('given a live client, when another takes its name in different capitals, then it is rejected', async () => {
    await createClient({ name: 'Acme Pipe Co' });

    await expectPgError(createClient({ name: 'ACME pipe co' }), '23505');
  });

  it("given a deleted client, when another takes its name, then it is accepted", async () => {
    await createClient({ name: 'Acme Pipe Co', deletedAt: new Date() });

    expect((await createClient({ name: 'Acme Pipe Co' })).name).toBe('Acme Pipe Co');
  });
});
