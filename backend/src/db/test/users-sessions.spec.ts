import { eq } from 'drizzle-orm';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import type { Role } from '../../users/roles.js';
import { sessions, users } from '../schema.js';
import { closeDatabase, createUser, db, expectPgError, resetDatabase } from './helpers.js';

beforeEach(resetDatabase);
afterAll(closeDatabase);

describe('users', () => {
  it('given an existing email, when another user signs up with it, then it is rejected', async () => {
    await createUser({ email: 'ada@larkspur.test' });
    await expectPgError(createUser({ email: 'ada@larkspur.test' }), '23505');
  });

  it('given an empty roles list, when a user is saved, then it is rejected', async () => {
    await expectPgError(createUser({ roles: [] }), '23514');
  });

  it('given no roles at all, when a user is saved, then it is rejected', async () => {
    await expectPgError(
      db
        .insert(users)
        .values({ firstName: 'A', lastName: 'B', title: 'T', location: 'L', email: 'x@y.test', passwordHash: 'h' } as never),
      '23502',
    );
  });

  it('given several roles, when a user is saved, then they round-trip as a list', async () => {
    const roles: Role[] = ['Dispatcher', 'Operations Management'];
    const user = await createUser({ roles });
    expect(user.roles).toEqual(roles);
  });

  it('given no settings, when a user is saved, then settings defaults to {}', async () => {
    expect((await createUser()).settings).toEqual({});
  });

  it('given a user without a password hash, when saved, then it is rejected', async () => {
    await expectPgError(
      db
        .insert(users)
        .values({ firstName: 'A', lastName: 'B', title: 'T', location: 'L', email: 'x@y.test', roles: ['Warehouse'] } as never),
      '23502',
    );
  });
});

describe('job and reporting details', () => {
  it.each(['title', 'location'] as const)('given a user without a %s, when saved, then it is rejected', async (field) => {
    const complete = { firstName: 'A', lastName: 'B', title: 'T', location: 'L', email: 'x@y.test', passwordHash: 'h', roles: ['Warehouse'] };

    await expectPgError(db.insert(users).values({ ...complete, [field]: undefined } as never), '23502');
  });

  it('given a title, phone, location and manager, when saved, then they round-trip', async () => {
    const manager = await createUser();
    const details = { title: 'Dock loader', phone: '(312) 555-0147', location: 'Central DC', managerId: manager.id };

    expect(await createUser(details)).toMatchObject(details);
  });

  it('given no phone or manager, when saved, then they are empty', async () => {
    expect(await createUser()).toMatchObject({ phone: null, managerId: null });
  });

  it('given a manager who does not exist, when saved, then it is rejected', async () => {
    await expectPgError(createUser({ managerId: '6f1c2f0e-8f3b-4d57-9a38-3f1d2f9a0c11' }), '23503');
  });

  it('given a user set to report to themselves, when saved, then it is rejected', async () => {
    const user = await createUser();

    await expectPgError(db.update(users).set({ managerId: user.id }).where(eq(users.id, user.id)), '23514');
  });

  it('given a manager is deleted, when their reportees are read, then they remain with no manager', async () => {
    const manager = await createUser();
    const reportee = await createUser({ managerId: manager.id });

    await db.delete(users).where(eq(users.id, manager.id));

    const [after] = await db.select().from(users).where(eq(users.id, reportee.id));
    expect(after.managerId).toBeNull();
  });
});

describe('sessions', () => {
  it('given a user, when a session is created, then it is not a demo session and expires in ~12 hours', async () => {
    const user = await createUser();
    const [session] = await db.insert(sessions).values({ userId: user.id }).returning();
    expect(session.isDemoUser).toBe(false);
    const hours = (session.expiresAt.getTime() - Date.now()) / 3_600_000;
    expect(hours).toBeGreaterThan(11.9);
    expect(hours).toBeLessThan(12.1);
  });

  it('given no user, when a session is saved, then it is rejected', async () => {
    await expectPgError(db.insert(sessions).values({} as never), '23502');
  });

  it('given a demo session, when it is saved, then is_demo_user round-trips as true', async () => {
    const user = await createUser();
    const [session] = await db.insert(sessions).values({ userId: user.id, isDemoUser: true }).returning();
    expect(session.isDemoUser).toBe(true);
  });

  it('given a user that does not exist, when a session references it, then it is rejected', async () => {
    await expectPgError(
      db.insert(sessions).values({ userId: '00000000-0000-0000-0000-000000000000' }),
      '23503',
    );
  });

  it('given a logged-in session, when its user is deleted, then the session is removed too', async () => {
    const user = await createUser();
    const [session] = await db.insert(sessions).values({ userId: user.id }).returning();
    await db.delete(users).where(eq(users.id, user.id));
    expect(await db.select().from(sessions).where(eq(sessions.id, session.id))).toHaveLength(0);
  });
});
