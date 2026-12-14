import { sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { shifts, warehouseCodes } from '../schema.js';
import {
  closeDatabase,
  createShift,
  createUser,
  createWarehouse,
  db,
  expectPgError,
  resetDatabase,
} from './helpers.js';

beforeEach(resetDatabase);
afterAll(closeDatabase);

const NOBODY = '6f1c2f0e-8f3b-4d57-9a38-3f1d2f9a0c11';
const START = new Date('2026-11-17T13:00:00.000Z');
const hoursAfter = (hours: number) => new Date(START.getTime() + hours * 60 * 60 * 1000);

async function shiftOwner() {
  const warehouse = await createWarehouse();
  const user = await createUser({ warehouseId: warehouse.id });
  return { userId: user.id, warehouseId: warehouse.id };
}

describe('shifts', () => {
  it('given a start and an end, when saved, then the instants round-trip', async () => {
    const owner = await shiftOwner();

    const shift = await createShift({ ...owner, startsAt: START, endsAt: hoursAfter(8) });

    expect(shift).toMatchObject({ ...owner, startsAt: START, endsAt: hoursAfter(8), deletedAt: null });
  });

  it.each([
    ['ends when it starts', 0],
    ['ends before it starts', -1],
    ['lasts longer than 18 hours', 18.25],
  ])('given a shift that %s, when saved, then it is rejected', async (_case, hours) => {
    const owner = await shiftOwner();

    await expectPgError(createShift({ ...owner, startsAt: START, endsAt: hoursAfter(hours) }), '23514');
  });

  it('given a shift of exactly 18 hours, when saved, then it is accepted', async () => {
    const owner = await shiftOwner();

    await expect(createShift({ ...owner, startsAt: START, endsAt: hoursAfter(18) })).resolves.toBeDefined();
  });

  it('given overlapping shifts for one person, when saved, then both are accepted', async () => {
    const owner = await shiftOwner();
    await createShift({ ...owner, startsAt: START, endsAt: hoursAfter(8) });

    await createShift({ ...owner, startsAt: hoursAfter(4), endsAt: hoursAfter(12) });

    expect(await db.select().from(shifts)).toHaveLength(2);
  });

  it.each(['userId', 'warehouseId'] as const)('given no %s, when saved, then it is rejected', async (field) => {
    const owner = await shiftOwner();

    await expectPgError(createShift({ ...owner, [field]: null as never }), '23502');
  });

  it.each([
    ['user', { userId: NOBODY }],
    ['warehouse', { warehouseId: 999 }],
  ])('given a %s that does not exist, when saved, then it is rejected', async (_case, over) => {
    const owner = await shiftOwner();

    await expectPgError(createShift({ ...owner, ...over }), '23503');
  });
});

describe("a shift's preset", () => {
  it.each(['early', 'mid', 'late'] as const)('given %s, when saved, then it is accepted whatever the hours', async (preset) => {
    const owner = await shiftOwner();

    expect((await createShift({ ...owner, preset, startsAt: START, endsAt: hoursAfter(3) })).preset).toBe(preset);
  });

  it('given none, when saved, then it is rejected', async () => {
    const owner = await shiftOwner();

    await expectPgError(createShift({ ...owner, preset: null as never }), '23502');
  });

  it("given a company's own name for a preset, when saved, then it is accepted", async () => {
    const owner = await shiftOwner();

    expect((await createShift({ ...owner, preset: 'shift 1' })).preset).toBe('shift 1');
  });
});

describe('warehouse time zone', () => {
  it('given no time zone, when a warehouse is saved, then it is rejected', async () => {
    const manager = await createUser();

    await expectPgError(
      db.execute(sql`insert into ${warehouseCodes} (code, name, manager_id, phone, address, city, state, zip)
        values ('WH09', 'Site', ${manager.id}, '1', 'a', 'c', 'NV', '89501')`),
      '23502',
    );
  });
});

describe("a user's warehouse", () => {
  it('given none, when saved, then they are at the corporate office', async () => {
    expect((await createUser()).warehouseId).toBeNull();
  });

  it('given a warehouse that does not exist, when saved, then it is rejected', async () => {
    await expectPgError(createUser({ warehouseId: 999 }), '23503');
  });
});
