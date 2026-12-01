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

const newUser = {
  firstName: 'Grace',
  lastName: 'Hopper',
  title: 'Dispatcher',
  location: 'Corporate office',
  email: 'grace@larkspur.test',
  password: 'compiler-queen',
  roles: ['Dispatcher'],
};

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
    ['post', '/users'],
    ['patch', `/users/${someId}`],
    ['post', `/users/${someId}/password`],
    ['patch', `/users/${someId}/settings`],
    ['post', `/users/${someId}/roles`],
    ['delete', `/users/${someId}/roles/Dispatcher`],
  ] as const)('%s %s responds 401', async (method, path) => {
    await api()[method](path).send({}).expect(401);
  });

  it('creates no user', async () => {
    await api().post('/users').send(newUser).expect(401);

    expect(await db.select().from(users)).toHaveLength(0);
  });

  it('changes nothing on an existing user', async () => {
    const user = await createUser({ firstName: 'Ada', roles: ['Warehouse'], passwordHash: await hashPassword('old-pass') });

    await api().patch(`/users/${user.id}`).send({ firstName: 'Renamed' }).expect(401);
    await api().post(`/users/${user.id}/password`).send({ currentPassword: 'old-pass', newPassword: 'new-pass-1' }).expect(401);
    await api().patch(`/users/${user.id}/settings`).send({ theme: 'dark' }).expect(401);
    await api().post(`/users/${user.id}/roles`).send({ role: 'Dispatcher' }).expect(401);

    const after = await stored(user.id);
    expect(after).toMatchObject({ firstName: 'Ada', roles: ['Warehouse'], settings: {} });
    expect(await verifyPassword('old-pass', after.passwordHash)).toBe(true);
  });
});

describe('who may manage users', () => {
  // ':id' is filled in with a real user so a refusal is the role check, not a missing user.
  const managementRoutes = [
    ['get', '/users', undefined],
    ['post', '/users', newUser],
    ['patch', '/users/:id', { firstName: 'Renamed' }],
    ['post', '/users/:id/roles', { role: 'Dispatcher' }],
    ['delete', '/users/:id/roles/Warehouse', undefined],
  ] as const;

  it.each(managementRoutes)('given no management role, %s %s responds 403', async (method, path, body) => {
    const { header } = await signedIn({ roles: NON_MANAGEMENT });
    const target = await createUser({ roles: ['Warehouse', 'Customer Service'] });

    await api()[method](path.replace(':id', target.id)).set(header).send(body).expect(403);
  });

  it('changes nothing when it refuses', async () => {
    const { header } = await signedIn({ roles: NON_MANAGEMENT });
    const target = await createUser({ firstName: 'Ada', roles: ['Warehouse', 'Customer Service'] });

    await api().post('/users').set(header).send(newUser).expect(403);
    await api().patch(`/users/${target.id}`).set(header).send({ firstName: 'Renamed' }).expect(403);
    await api().post(`/users/${target.id}/roles`).set(header).send({ role: 'Dispatcher' }).expect(403);
    await api().delete(`/users/${target.id}/roles/Warehouse`).set(header).expect(403);

    expect(await stored(target.id)).toMatchObject({ firstName: 'Ada', roles: ['Warehouse', 'Customer Service'] });
    expect(await db.select().from(users)).toHaveLength(2);
  });

  it.each(MANAGEMENT)('given %s, can list, create, edit, and add and remove roles', async (role) => {
    const { header } = await signedInManager([role]);
    const target = await createUser({ roles: ['Warehouse'] });

    await api().get('/users').set(header).expect(200);
    await api().post('/users').set(header).send(newUser).expect(201);
    await api().patch(`/users/${target.id}`).set(header).send({ firstName: 'Renamed' }).expect(200);
    await api().post(`/users/${target.id}/roles`).set(header).send({ role: 'Dispatcher' }).expect(201);
    await api().delete(`/users/${target.id}/roles/Dispatcher`).set(header).expect(200);
  });

  it('given a management role among others, still allows it', async () => {
    const { header } = await signedIn({ roles: ['Warehouse', 'Dispatcher', 'Accounting Management'] });

    await api().post('/users').set(header).send(newUser).expect(201);
  });

  it('checks roles on every request, so losing the management role takes effect at once', async () => {
    const { user, header } = await signedInManager();
    await api().get('/users').set(header).expect(200);

    await db.update(users).set({ roles: ['Warehouse'] }).where(eq(users.id, user.id));

    await api().get('/users').set(header).expect(403);
    await api().post('/users').set(header).send(newUser).expect(403);
  });
});

describe('POST /users', () => {
  it('creates the user, stores only a hash, and never returns it', async () => {
    const { header } = await signedInManager();

    const res = await api().post('/users').set(header).send(newUser).expect(201);

    expect(res.body).toMatchObject({ firstName: 'Grace', email: 'grace@larkspur.test', roles: ['Dispatcher'] });
    expect(res.body.password).toBeUndefined();
    expect(res.body.passwordHash).toBeUndefined();
    expect(await verifyPassword('compiler-queen', (await stored(res.body.id)).passwordHash)).toBe(true);
  });

  it.each([
    ['title', undefined],
    ['title', ''],
    ['location', undefined],
    ['location', ''],
  ])('given the %s %j, responds 400 and creates no user', async (field, value) => {
    const { header } = await signedInManager();

    await api().post('/users').set(header).send({ ...newUser, [field]: value }).expect(400);

    expect(await db.select().from(users)).toHaveLength(1);
  });

  it('given a duplicate email, responds 409', async () => {
    const { header } = await signedInManager();
    await api().post('/users').set(header).send(newUser).expect(201);

    await api().post('/users').set(header).send(newUser).expect(409);
  });

  it('given an unknown role, responds 400', async () => {
    const { header } = await signedInManager();

    await api().post('/users').set(header).send({ ...newUser, roles: ['Wizard'] }).expect(400);
  });

  it('given no roles, responds 400', async () => {
    const { header } = await signedInManager();

    await api().post('/users').set(header).send({ ...newUser, roles: [] }).expect(400);
  });
});

/** The rules under test, written out here rather than imported so the spec states them independently. */
const TEXT_FIELDS = [
  ['firstName', 'First name'],
  ['lastName', 'Last name'],
  ['title', 'Title'],
  ['location', 'Location'],
] as const;
const GOOD_PHONES = ['555-0100', '(312) 555-0143', '+1 312.555.0143', '5'.repeat(30)];
const BAD_PHONES = ['', '       ', '123456', 'call me maybe', '555-0100 ext 4', '-------', '5'.repeat(31)];

/** Creates a user as a manager would, with `changes` over the valid body. */
async function postUser(changes: Record<string, unknown> = {}) {
  const { header } = await signedInManager();
  return api().post('/users').set(header).send({ ...newUser, ...changes });
}

/** Edits a fresh user, returning the response and the row as it is now stored. */
async function patchUser(changes: Record<string, unknown>, existing: Parameters<typeof createUser>[0] = {}) {
  const { header } = await signedInManager();
  const user = await createUser(existing);
  const res = await api().patch(`/users/${user.id}`).set(header).send(changes);
  return { res, before: user, after: await stored(user.id) };
}

describe.each(TEXT_FIELDS)('the %s of a user', (field, label) => {
  it('is saved without surrounding spaces, when creating and when editing', async () => {
    const created = await postUser({ [field]: '  Trimmed  ' });
    const { after } = await patchUser({ [field]: '  Edited  ' });

    expect(created.body[field]).toBe('Trimmed');
    expect(after[field]).toBe('Edited');
  });

  it('may be 100 characters long', async () => {
    expect((await postUser({ [field]: 'a'.repeat(100) })).status).toBe(201);
    expect((await patchUser({ [field]: 'b'.repeat(100) })).res.status).toBe(200);
  });

  it.each([
    ['only spaces', '   '],
    ['101 characters', 'a'.repeat(101)],
  ])('given %s, is refused when creating and when editing', async (_case: string, value: string) => {
    const created = await postUser({ [field]: value });
    const { res, before, after } = await patchUser({ [field]: value });

    expect(created.status).toBe(400);
    expect(res.status).toBe(400);
    expect(after[field]).toBe(before[field]);
  });

  it('given none when creating, says it is required', async () => {
    const res = await postUser({ [field]: undefined });

    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body.message)).toContain(`${label} is required`);
  });
});

describe('email addresses', () => {
  it('are saved in lowercase without surrounding spaces, when creating and when editing', async () => {
    const created = await postUser({ email: '  Grace.Hopper@Larkspur.TEST ' });
    const { after } = await patchUser({ email: 'ADA@Larkspur.test' });

    expect(created.body.email).toBe('grace.hopper@larkspur.test');
    expect(after.email).toBe('ada@larkspur.test');
  });

  it('given one that differs from another only by capitals, responds 409', async () => {
    await createUser({ email: 'grace@larkspur.test' });

    expect((await postUser({ email: 'GRACE@larkspur.test' })).status).toBe(409);
  });

  it('given something that is not an address, says so', async () => {
    const res = await postUser({ email: 'grace' });

    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body.message)).toContain('Email');
  });
});

describe('refusals only the database can see', () => {
  const EMAIL_TAKEN = 'Email is already used by another user';

  it('given an email another user has, says the email is taken, when creating and when editing', async () => {
    await createUser({ email: 'taken@larkspur.test' });

    const created = await postUser({ email: 'taken@larkspur.test' });
    const { res } = await patchUser({ email: 'Taken@larkspur.test' });

    expect([created.status, res.status]).toEqual([409, 409]);
    expect(created.body.message).toBe(EMAIL_TAKEN);
    expect(res.body.message).toBe(EMAIL_TAKEN);
  });

  it('given a manager set as their own manager, says so', async () => {
    const { header } = await signedInManager();
    const user = await createUser({ roles: ['Warehouse Management'] });

    const res = await api().patch(`/users/${user.id}`).set(header).send({ managerId: user.id }).expect(400);

    expect(res.body.message).toBe('Manager cannot be the user themselves');
  });
});

describe('password length', () => {
  it.each([
    [7, 400],
    [8, 201],
    [64, 201],
    [65, 400],
  ])('given a new user with %i characters, responds %i', async (length: number, status: number) => {
    expect((await postUser({ password: 'p'.repeat(length) })).status).toBe(status);
  });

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

describe('phone numbers', () => {
  it('are optional', async () => {
    const res = await postUser();

    expect(res.status).toBe(201);
    expect(res.body.phone).toBeNull();
  });

  it.each(GOOD_PHONES)('accepts %j when creating and when editing', async (phone) => {
    expect((await postUser({ phone })).body.phone).toBe(phone);
    expect((await patchUser({ phone })).after.phone).toBe(phone);
  });

  it.each(BAD_PHONES)('refuses %j, naming the field', async (phone) => {
    const created = await postUser({ phone });
    const { res, after } = await patchUser({ phone }, { phone: '555-0100' });

    expect(created.status).toBe(400);
    expect(res.status).toBe(400);
    expect(JSON.stringify(res.body.message)).toContain('Phone');
    expect(after.phone).toBe('555-0100');
  });

  it('given null when editing, is cleared', async () => {
    const { res, after } = await patchUser({ phone: null }, { phone: '555-0100' });

    expect(res.status).toBe(200);
    expect(after.phone).toBeNull();
  });
});

describe("a user's manager", () => {
  const createManager = (role: Role = 'Warehouse Management') => createUser({ roles: [role] });

  it('is optional', async () => {
    const res = await postUser();

    expect(res.status).toBe(201);
    expect(res.body.managerId).toBeNull();
  });

  it.each(MANAGEMENT)('may hold %s, when creating and when editing', async (role) => {
    const manager = await createManager(role);

    expect((await postUser({ managerId: manager.id })).body.managerId).toBe(manager.id);
    expect((await patchUser({ managerId: manager.id })).after.managerId).toBe(manager.id);
  });

  it('given a user with no management role, is refused when creating and when editing', async () => {
    const notManager = await createUser({ roles: NON_MANAGEMENT });

    const created = await postUser({ managerId: notManager.id });
    const { res, after } = await patchUser({ managerId: notManager.id });

    expect(created.status).toBe(400);
    expect(JSON.stringify(created.body.message)).toContain('Manager');
    expect(res.status).toBe(400);
    expect(after.managerId).toBeNull();
    expect(await db.select().from(users).where(eq(users.email, newUser.email))).toEqual([]);
  });

  it.each([
    ['no such user', '6f1c2f0e-8f3b-4d57-9a38-3f1d2f9a0c11'],
    ['not an id at all', 'priya'],
  ])('given %s, responds 400', async (_case: string, managerId: string) => {
    expect((await postUser({ managerId })).status).toBe(400);
  });

  it('given the user themselves, even as a manager, responds 400', async () => {
    const { header } = await signedInManager();
    const user = await createManager();

    await api().patch(`/users/${user.id}`).set(header).send({ managerId: user.id }).expect(400);

    expect((await stored(user.id)).managerId).toBeNull();
  });

  it('given null when editing, is cleared', async () => {
    const manager = await createManager();

    const { res, after } = await patchUser({ managerId: null }, { managerId: manager.id });

    expect(res.status).toBe(200);
    expect(after.managerId).toBeNull();
  });

  it('keeps their reports when they lose their management role', async () => {
    const { header } = await signedInManager();
    const manager = await createUser({ roles: ['Warehouse', 'Warehouse Management'] });
    const report = await createUser({ managerId: manager.id });

    await api().delete(`/users/${manager.id}/roles/Warehouse Management`).set(header).expect(200);

    expect((await stored(report.id)).managerId).toBe(manager.id);
  });

  it('given an edit to something else, is left alone even if the manager lost their role since', async () => {
    const former = await createUser({ roles: ['Warehouse'] });

    const { res, after } = await patchUser({ title: 'Shift lead' }, { managerId: former.id });

    expect(res.status).toBe(200);
    expect(after.managerId).toBe(former.id);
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

describe('PATCH /users/:id', () => {
  it('updates profile fields', async () => {
    const { header } = await signedInManager();
    const user = await createUser();

    const res = await api().patch(`/users/${user.id}`).set(header).send({ firstName: 'Renamed' }).expect(200);

    expect(res.body.firstName).toBe('Renamed');
  });

  it.each([
    ['title', 'Shift lead'],
    ['location', 'Remote'],
  ] as const)('updates the %s', async (field, value) => {
    const { header } = await signedInManager();
    const user = await createUser();

    const res = await api().patch(`/users/${user.id}`).set(header).send({ [field]: value }).expect(200);

    expect(res.body[field]).toBe(value);
  });

  it.each(['title', 'location'] as const)('given a blank %s, responds 400 and keeps the old one', async (field) => {
    const { header } = await signedInManager();
    const user = await createUser();

    await api().patch(`/users/${user.id}`).set(header).send({ [field]: '' }).expect(400);

    expect((await stored(user.id))[field]).toBe(user[field]);
  });

  it('given a password in the body, rejects it (use the password endpoint)', async () => {
    const { header } = await signedInManager();
    const user = await createUser({ passwordHash: await hashPassword('old-pass') });

    await api().patch(`/users/${user.id}`).set(header).send({ password: 'sneaky' }).expect(400);

    expect(await verifyPassword('old-pass', (await stored(user.id)).passwordHash)).toBe(true);
  });

  it('given an unknown user, responds 404', async () => {
    const { header } = await signedInManager();

    await api().patch('/users/6f1c2f0e-8f3b-4d57-9a38-3f1d2f9a0c11').set(header).send({ firstName: 'x' }).expect(404);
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

describe('roles', () => {
  it('POST /users/:id/roles adds a role', async () => {
    const { header } = await signedInManager();
    const user = await createUser({ roles: ['Warehouse'] });

    const res = await api().post(`/users/${user.id}/roles`).set(header).send({ role: 'Dispatcher' }).expect(201);

    expect(res.body.roles).toEqual(['Warehouse', 'Dispatcher']);
  });

  it('POST /users/:id/roles given a role they already have, adds nothing twice', async () => {
    const { header } = await signedInManager();
    const user = await createUser({ roles: ['Warehouse'] });

    const res = await api().post(`/users/${user.id}/roles`).set(header).send({ role: 'Warehouse' }).expect(201);

    expect(res.body.roles).toEqual(['Warehouse']);
  });

  it('POST /users/:id/roles given an unknown role, responds 400', async () => {
    const { header } = await signedInManager();
    const user = await createUser();

    await api().post(`/users/${user.id}/roles`).set(header).send({ role: 'Wizard' }).expect(400);
  });

  it('DELETE /users/:id/roles/:role removes a role', async () => {
    const { header } = await signedInManager();
    const user = await createUser({ roles: ['Warehouse', 'Dispatcher'] });

    const res = await api().delete(`/users/${user.id}/roles/Dispatcher`).set(header).expect(200);

    expect(res.body.roles).toEqual(['Warehouse']);
  });

  it('DELETE /users/:id/roles/:role given their only role, responds 409', async () => {
    const { header } = await signedInManager();
    const user = await createUser({ roles: ['Warehouse'] });

    await api().delete(`/users/${user.id}/roles/Warehouse`).set(header).expect(409);

    expect((await stored(user.id)).roles).toEqual(['Warehouse']);
  });
});
