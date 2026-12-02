import { eq, sql } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { shifts, timeOff, userStatuses, users, warehouseCodes } from '../schema.js';
import {
  closeDatabase,
  createShift,
  createTimeOff,
  createUser,
  createUserStatus,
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

describe('time off', () => {
  it.each(['vacation', 'sick', 'leave'] as const)('given %s, when saved, then it round-trips with whole dates', async (type) => {
    const { userId } = await shiftOwner();

    const record = await createTimeOff({ userId, type, startDate: '2026-11-16', endDate: '2026-11-18' });

    expect(record).toMatchObject({ userId, type, startDate: '2026-11-16', endDate: '2026-11-18' });
  });

  it('given one day, when it starts and ends on the same date, then it is accepted', async () => {
    const { userId } = await shiftOwner();

    await expect(createTimeOff({ userId, startDate: '2026-11-16', endDate: '2026-11-16' })).resolves.toBeDefined();
  });

  it('given an end before the start, when saved, then it is rejected', async () => {
    const { userId } = await shiftOwner();

    await expectPgError(createTimeOff({ userId, startDate: '2026-11-17', endDate: '2026-11-16' }), '23514');
  });

  it('given a type that is not vacation, sick or leave, when saved, then it is rejected', async () => {
    const { userId } = await shiftOwner();

    await expectPgError(createTimeOff({ userId, type: 'sabbatical' as never }), '23514');
  });

  it('given a user who does not exist, when saved, then it is rejected', async () => {
    await expectPgError(createTimeOff({ userId: NOBODY }), '23503');
  });

  it('given its user is deleted, then it goes with them', async () => {
    const user = await createUser();
    await createTimeOff({ userId: user.id });

    await db.delete(users).where(eq(users.id, user.id));

    expect(await db.select().from(timeOff)).toEqual([]);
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

describe('current status', () => {
  it.each(['on_shift', 'training', 'lunch', 'break', 'off'] as const)('given %s, when saved, then it is accepted', async (status) => {
    const { id: userId } = await createUser();

    expect(await createUserStatus({ userId, status })).toMatchObject({ userId, status });
  });

  it.each(['sick', 'vacation', 'leave'])('given %s, which comes from time off, when saved, then it is rejected', async (status) => {
    const { id: userId } = await createUser();

    await expectPgError(createUserStatus({ userId, status: status as never }), '23514');
  });

  it('given someone who already has a status, when a second is saved, then it is rejected', async () => {
    const { id: userId } = await createUser();
    await createUserStatus({ userId });

    await expectPgError(createUserStatus({ userId, status: 'break' }), '23505');
  });

  it('given a user who does not exist, when saved, then it is rejected', async () => {
    await expectPgError(createUserStatus({ userId: NOBODY }), '23503');
  });

  it('given its user is deleted, then it goes with them', async () => {
    const { id: userId } = await createUser();
    await createUserStatus({ userId });

    await db.delete(users).where(eq(users.id, userId));

    expect(await db.select().from(userStatuses)).toEqual([]);
  });
});

describe('ids', () => {
  it('numbers shifts, time off and statuses with counting integers', async () => {
    const owner = await shiftOwner();
    const other = await createUser();

    const pairs = [
      [await createShift(owner), await createShift(owner)],
      [await createTimeOff({ userId: owner.userId }), await createTimeOff({ userId: owner.userId })],
      [await createUserStatus({ userId: owner.userId }), await createUserStatus({ userId: other.id })],
    ];

    for (const [first, second] of pairs) {
      expect(Number.isInteger(first.id)).toBe(true);
      expect(second.id).toBe(first.id + 1);
    }
  });
});
