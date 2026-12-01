import { count, is } from 'drizzle-orm';
import { PgTable } from 'drizzle-orm/pg-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDatabase } from '../seed/index.js';
import { DEMO_USER_EMAIL } from '../seed/people.js';
import * as schema from '../schema.js';
import { closeDatabase, db, resetDatabase } from './helpers.js';

const tables = Object.values<unknown>(schema).filter((t): t is PgTable => is(t, PgTable));
const rowCounts = () => Promise.all(tables.map(async (t) => (await db.select({ n: count() }).from(t))[0].n));

beforeAll(async () => {
  await resetDatabase();
  await seedDatabase(db);
}, 60_000);
afterAll(closeDatabase);

describe('the seeded team', () => {
  const everyone = () => db.select().from(schema.users);
  /** Warehouse staff who manage nobody; written out here so the spec states the rule independently. */
  const isRegularWarehouse = (user: { roles: string[] }) => user.roles.length === 1 && user.roles[0] === 'Warehouse';

  it('has every other user report to the Demo User, who reports to nobody', async () => {
    const all = await everyone();
    const demo = all.find((u) => u.email === DEMO_USER_EMAIL)!;
    const others = all.filter((u) => u.id !== demo.id);

    expect(demo.managerId).toBeNull();
    expect(others.filter((u) => u.managerId !== demo.id)).toEqual([]);
  });

  it('gives the Demo User both regular warehouse staff and the other managers as direct reports', async () => {
    const reportees = (await everyone()).filter((u) => Boolean(u.managerId));
    const roles = reportees.flatMap((u) => u.roles);

    expect(reportees.some(isRegularWarehouse)).toBe(true);
    expect(roles).toEqual(
      expect.arrayContaining(['Operations Management', 'Warehouse Management', 'Accounting Management']),
    );
  });
});

describe('running the seed again', () => {
  it('refuses when the database already has data, and leaves it untouched', async () => {
    const before = await rowCounts();

    await expect(seedDatabase(db)).rejects.toThrow(/not empty/i);

    expect(await rowCounts()).toEqual(before);
  });

  it('with reset, wipes and reseeds to the same row counts', async () => {
    const before = await rowCounts();

    await seedDatabase(db, { reset: true });

    expect(await rowCounts()).toEqual(before);
  }, 60_000);
});
