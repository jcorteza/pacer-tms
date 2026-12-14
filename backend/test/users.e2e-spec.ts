import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { users } from '../src/db/schema.js';
import { closeDatabase, createUser, db, resetDatabase } from '../src/db/test/helpers.js';
import { hashPassword, verifyPassword } from '../src/users/password.js';
import { ROLES, type Role } from '../src/users/roles.js';
import { apiClient, createTestApp, signedIn, signedInManager } from './support/app.js';

let app: INestApplication;
const api = () => apiClient(app);
const stored = async (id: string) => (await db.select().from(users).where(eq(users.id, id)))[0];

/** The rule under test, written out here rather than imported so the spec states it independently. */
const MANAGEMENT: Role[] = ['Operations Management', 'Warehouse Management', 'Accounting Management'];
const NON_MANAGEMENT = ROLES.filter((role) => !MANAGEMENT.includes(role));

beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
  await closeDatabase();
});
beforeEach(resetDatabase);

describe('without a session', () => {
  const someId = '6f1c2f0e-8f3b-4d57-9a38-3f1d2f9a0c11';

  it.each([
    ['get', '/users'],
    ['post', `/users/${someId}/password`],
    ['patch', `/users/${someId}/settings`],
  ] as const)('%s %s responds 401', async (method, path) => {
    await api()[method](path).send({}).expect(401);
  });

  it('changes nothing on an existing user', async () => {
    const user = await createUser({ passwordHash: await hashPassword('old-pass') });

    await api().post(`/users/${user.id}/password`).send({ currentPassword: 'old-pass', newPassword: 'new-pass-1' }).expect(401);
    await api().patch(`/users/${user.id}/settings`).send({ theme: 'dark' }).expect(401);

    const after = await stored(user.id);
    expect(after.settings).toEqual({});
    expect(await verifyPassword('old-pass', after.passwordHash)).toBe(true);
  });
});

describe('who may list users', () => {
  it.each(MANAGEMENT)('given %s, can', async (role) => {
    const { header } = await signedInManager([role]);

    await api().get('/users').set(header).expect(200);
  });

  it('given no management role, responds 403', async () => {
    const { header } = await signedIn({ roles: NON_MANAGEMENT });

    await api().get('/users').set(header).expect(403);
  });

  it('given a management role among others, still allows it', async () => {
    const { header } = await signedIn({ roles: ['Warehouse', 'Dispatcher', 'Accounting Management'] });

    await api().get('/users').set(header).expect(200);
  });

  it('checks roles on every request, so losing the management role takes effect at once', async () => {
    const { user, header } = await signedInManager();
    await api().get('/users').set(header).expect(200);

    await db.update(users).set({ roles: ['Warehouse'] }).where(eq(users.id, user.id));

    await api().get('/users').set(header).expect(403);
  });
});

describe('new password length', () => {
  it.each([
    [7, 400],
    [8, 204],
    [64, 204],
    [65, 400],
  ])('given a password change to %i characters, responds %i', async (length: number, status: number) => {
    const { user, header } = await signedIn({ passwordHash: await hashPassword('old-pass') });

    await api()
      .post(`/users/${user.id}/password`)
      .set(header)
      .send({ currentPassword: 'old-pass', newPassword: 'p'.repeat(length) })
      .expect(status);
  });
});

describe('GET /users', () => {
  it('lists users without their password hashes', async () => {
    const { header } = await signedInManager();
    await createUser({ firstName: 'Grace', lastName: 'Hopper' });

    const res = await api().get('/users').set(header).expect(200);

    expect(res.body).toMatchObject({ page: 1, pageSize: 50, total: 2 });
    expect(res.body.data).toHaveLength(2);
    for (const user of res.body.data) {
      expect(user).toMatchObject({ id: expect.any(String), firstName: expect.any(String), email: expect.any(String) });
      expect(user.passwordHash).toBeUndefined();
    }
  });

  it('given ?role=, lists only users holding that role', async () => {
    const { header } = await signedInManager(['Operations Management']);
    const manager = await createUser({ firstName: 'Priya', roles: ['Warehouse Management', 'Warehouse'] });
    await createUser({ roles: ['Warehouse'] });

    const res = await api().get('/users').query({ role: 'Warehouse Management' }).set(header).expect(200);

    expect(res.body.total).toBe(1);
    expect(res.body.data.map((u: { id: string }) => u.id)).toEqual([manager.id]);
  });

  it('given an unknown role, responds 400', async () => {
    const { header } = await signedInManager();

    await api().get('/users').query({ role: 'Wizard' }).set(header).expect(400);
  });
});

describe('POST /users/:id/password', () => {
  it('given the current password, changes the signed-in user\'s own password', async () => {
    const { user, header } = await signedIn({ passwordHash: await hashPassword('old-pass') });

    await api().post(`/users/${user.id}/password`).set(header).send({ currentPassword: 'old-pass', newPassword: 'new-pass-1' }).expect(204);

    expect(await verifyPassword('new-pass-1', (await stored(user.id)).passwordHash)).toBe(true);
  });

  it('given the wrong current password, responds 403 and changes nothing', async () => {
    const { user, header } = await signedIn({ passwordHash: await hashPassword('old-pass') });

    await api().post(`/users/${user.id}/password`).set(header).send({ currentPassword: 'guess', newPassword: 'new-pass-1' }).expect(403);

    expect(await verifyPassword('old-pass', (await stored(user.id)).passwordHash)).toBe(true);
  });

  it('given another user\'s id, responds 403 and changes nothing, even with their current password', async () => {
    const { header } = await signedIn();
    const other = await createUser({ passwordHash: await hashPassword('their-pass') });

    await api().post(`/users/${other.id}/password`).set(header).send({ currentPassword: 'their-pass', newPassword: 'new-pass-1' }).expect(403);

    expect(await verifyPassword('their-pass', (await stored(other.id)).passwordHash)).toBe(true);
  });

  it('given another user\'s id, a manager is refused too (passwords are personal)', async () => {
    const { header } = await signedInManager();
    const other = await createUser({ passwordHash: await hashPassword('their-pass') });

    await api().post(`/users/${other.id}/password`).set(header).send({ currentPassword: 'their-pass', newPassword: 'new-pass-1' }).expect(403);

    expect(await verifyPassword('their-pass', (await stored(other.id)).passwordHash)).toBe(true);
  });

  it('given an id that matches no user, responds 403 like any other id that is not the caller\'s', async () => {
    const { header } = await signedIn();

    await api()
      .post('/users/6f1c2f0e-8f3b-4d57-9a38-3f1d2f9a0c11/password')
      .set(header)
      .send({ currentPassword: 'x', newPassword: 'new-pass-1' })
      .expect(403);
  });
});

describe('POST /users/:id/password in demo mode', () => {
  beforeEach(() => {
    vi.stubEnv('DEMO_MODE', 'true');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('responds 403 and changes nothing, even for the caller\'s own account with the right current password', async () => {
    const { user, header } = await signedIn({ passwordHash: await hashPassword('old-pass') });

    await api().post(`/users/${user.id}/password`).set(header).send({ currentPassword: 'old-pass', newPassword: 'new-pass-1' }).expect(403);

    expect(await verifyPassword('old-pass', (await stored(user.id)).passwordHash)).toBe(true);
  });
});

describe('PATCH /users/:id/settings', () => {
  it('merges the given keys into the signed-in user\'s own settings', async () => {
    const { user, header } = await signedIn({ settings: { theme: 'dark', timezone: 'UTC' } });

    const res = await api().patch(`/users/${user.id}/settings`).set(header).send({ timezone: 'America/Los_Angeles' }).expect(200);

    expect(res.body.settings).toEqual({ theme: 'dark', timezone: 'America/Los_Angeles' });
  });

  it('given another user\'s id, responds 403 and changes nothing', async () => {
    const { header } = await signedIn();
    const other = await createUser({ settings: { theme: 'dark' } });

    await api().patch(`/users/${other.id}/settings`).set(header).send({ theme: 'light' }).expect(403);

    expect((await stored(other.id)).settings).toEqual({ theme: 'dark' });
  });

  it('given another user\'s id, a manager is refused too (settings are personal)', async () => {
    const { header } = await signedInManager();
    const other = await createUser({ settings: { theme: 'dark' } });

    await api().patch(`/users/${other.id}/settings`).set(header).send({ theme: 'light' }).expect(403);

    expect((await stored(other.id)).settings).toEqual({ theme: 'dark' });
  });
});
