import type { INestApplication } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { DEMO_USER_EMAIL } from '../src/db/seed/people.js';
import { clients, sessions, users } from '../src/db/schema.js';
import { closeDatabase, db, resetDatabase } from '../src/db/test/helpers.js';
import { hashPassword } from '../src/users/password.js';
import { ROLES } from '../src/users/roles.js';
import { apiClient, createTestApp, signedIn } from './support/app.js';
import { createClient, createUser } from '../src/db/test/helpers.js';

let app: INestApplication;
const api = () => apiClient(app);

beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
  await closeDatabase();
});
beforeEach(resetDatabase);

describe('POST /sessions', () => {
  it('ignores capitals and surrounding spaces in the email', async () => {
    const user = await createUser({ email: 'ada@larkspur.test', passwordHash: await hashPassword('s3cret-pass') });

    const res = await api().post('/sessions').send({ email: '  Ada@Larkspur.TEST ', password: 's3cret-pass' }).expect(201);

    expect(res.body.userId).toBe(user.id);
  });

  it('given the right credentials, starts a session that lasts 12 hours', async () => {
    const user = await createUser({ email: 'ada@larkspur.test', passwordHash: await hashPassword('s3cret-pass') });

    const res = await api().post('/sessions').send({ email: 'ada@larkspur.test', password: 's3cret-pass' }).expect(201);

    const twelveHours = 12 * 60 * 60 * 1000;
    expect(res.body.userId).toBe(user.id);
    expect(res.body.isDemoUser).toBe(false);
    expect(new Date(res.body.expiresAt).getTime() - Date.now()).toBeGreaterThan(twelveHours - 60_000);
    expect(new Date(res.body.expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(twelveHours);
  });

  it('also returns the signed-in user, without their password hash', async () => {
    const user = await createUser({
      firstName: 'Dana',
      lastName: 'Whitfield',
      email: 'dana@larkspurfreight.test',
      roles: ['Dispatcher'],
      passwordHash: await hashPassword('s3cret-pass'),
    });

    const res = await api().post('/sessions').send({ email: 'dana@larkspurfreight.test', password: 's3cret-pass' }).expect(201);

    expect(res.body.user).toEqual({
      id: user.id,
      firstName: 'Dana',
      lastName: 'Whitfield',
      email: 'dana@larkspurfreight.test',
      roles: ['Dispatcher'],
    });
  });

  it('given the wrong password, responds 401 and creates no session', async () => {
    await createUser({ email: 'ada@larkspur.test', passwordHash: await hashPassword('s3cret-pass') });

    await api().post('/sessions').send({ email: 'ada@larkspur.test', password: 'wrong' }).expect(401);

    expect(await db.select().from(sessions)).toHaveLength(0);
  });

  it('given an unknown email, responds 401', async () => {
    await api().post('/sessions').send({ email: 'nobody@larkspur.test', password: 'whatever' }).expect(401);
  });

  it('given a malformed body, responds 400', async () => {
    await api().post('/sessions').send({ email: 'not-an-email' }).expect(400);
  });

  it('given no credentials outside demo mode, responds 400 and creates no session', async () => {
    await api().post('/sessions').expect(400);

    expect(await db.select().from(sessions)).toHaveLength(0);
  });
});

describe('POST /sessions in demo mode', () => {
  beforeEach(() => {
    vi.stubEnv('DEMO_MODE', 'true');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('given no credentials, starts a 12 hour demo session for a Demo User holding every role', async () => {
    const res = await api().post('/sessions').expect(201);

    const twelveHours = 12 * 60 * 60 * 1000;
    expect(res.body.isDemoUser).toBe(true);
    expect(res.body.userId).toBe(res.body.user.id);
    expect(res.body.user).toMatchObject({ firstName: 'Demo', lastName: 'User' });
    expect(res.body.user.roles).toHaveLength(ROLES.length);
    expect(res.body.user.roles).toEqual(expect.arrayContaining([...ROLES]));
    expect(res.body.user.passwordHash).toBeUndefined();
    expect(new Date(res.body.expiresAt).getTime() - Date.now()).toBeGreaterThan(twelveHours - 60_000);
    expect(new Date(res.body.expiresAt).getTime() - Date.now()).toBeLessThanOrEqual(twelveHours);
  });

  it('stores the session as a demo session', async () => {
    const res = await api().post('/sessions').expect(201);

    const [stored] = await db.select().from(sessions).where(eq(sessions.id, res.body.id));
    expect(stored).toMatchObject({ userId: res.body.user.id, isDemoUser: true });
  });

  it('lets the demo session write, like any signed-in user', async () => {
    const { body: session } = await api().post('/sessions').expect(201);

    await api()
      .post('/clients')
      .set({ 'x-session-id': session.id })
      .send({
        name: 'Demo client',
        billingAddress: '1 Billing St',
        billingContact: { name: 'Bill', email: 'bill@c.test', phone: '555-0100' },
        shippingContact: { name: 'Ship', email: 'ship@c.test', phone: '555-0101' },
      })
      .expect(201);
  });

  it('lets the demo user list users too, since it holds the management roles', async () => {
    const { body: session } = await api().post('/sessions').expect(201);

    await api().get('/users').set({ 'x-session-id': session.id }).expect(200);
  });

  it('given a real account\'s valid credentials, responds 403 and starts no session (login is disabled)', async () => {
    await createUser({ email: 'ada@larkspur.test', passwordHash: await hashPassword('s3cret-pass') });

    await api().post('/sessions').send({ email: 'ada@larkspur.test', password: 's3cret-pass' }).expect(403);

    expect(await db.select().from(sessions)).toHaveLength(0);
    expect(await db.select().from(users)).toHaveLength(1); // a refused sign-in resets nothing
  });
});

describe('resetting the data for a new demo session', () => {
  beforeEach(() => {
    vi.stubEnv('DEMO_MODE', 'true');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const startDemo = async () => (await api().post('/sessions').expect(201)).body;
  const demoUsers = () => db.select().from(users).where(eq(users.email, DEMO_USER_EMAIL));
  const leftoverClients = () => db.select().from(clients).where(eq(clients.name, 'Leftover'));

  it('wipes what was there and fills the database with the sample data', async () => {
    await createClient({ name: 'Leftover' });

    await startDemo();

    expect(await leftoverClients()).toEqual([]);
    expect((await db.select().from(clients)).length).toBeGreaterThan(0);
    expect((await db.select().from(users)).length).toBeGreaterThan(1);
  }, 30_000);

  it('leaves exactly one Demo User, signed in, with everyone else reporting to them', async () => {
    await startDemo();
    const session = await startDemo();

    const found = await demoUsers();
    expect(found.map((u) => u.id)).toEqual([session.user.id]);
    const others = (await db.select().from(users)).filter((u) => u.id !== session.user.id);
    expect(others.filter((u) => u.managerId !== session.user.id)).toEqual([]);
  }, 30_000);

  it('ends the previous demo session', async () => {
    const first = await startDemo();

    const second = await startDemo();

    await api().get('/team').set({ 'x-session-id': first.id }).expect(401);
    await api().get('/team').set({ 'x-session-id': second.id }).expect(200);
  }, 30_000);

  it('given two sessions started at once, finishes both and leaves one clean set of data', async () => {
    await Promise.all([startDemo(), startDemo()]);

    expect(await demoUsers()).toHaveLength(1);
    expect(await db.select().from(sessions)).toHaveLength(1);
  }, 30_000);

  it('given the sample data cannot be written, keeps the data and sessions that were there', async () => {
    await createClient({ name: 'Leftover' });
    const { session } = await signedIn();
    // The status log is written last, so refusing it fails the reset after the wipe and most of the refill.
    await db.execute(sql`create function refuse_insert() returns trigger language plpgsql as $$ begin raise exception 'refused'; end $$`);
    await db.execute(sql`create trigger refuse_status_log before insert on status_change_log execute function refuse_insert()`);

    try {
      await api().post('/sessions').expect(500);
    } finally {
      await db.execute(sql`drop function refuse_insert cascade`);
    }

    expect(await leftoverClients()).toHaveLength(1);
    expect((await db.select().from(sessions)).map((s) => s.id)).toEqual([session.id]);
  }, 30_000);
});

describe('signing in outside demo mode', () => {
  it('changes no other data', async () => {
    await createClient({ name: 'Keep me' });
    await createUser({ email: 'ada@larkspur.test', passwordHash: await hashPassword('s3cret-pass') });

    await api().post('/sessions').send({ email: 'ada@larkspur.test', password: 's3cret-pass' }).expect(201);

    expect(await db.select().from(clients)).toHaveLength(1);
    expect(await db.select().from(users)).toHaveLength(1);
  });

  // An address no other test signs in with: the login limit counts attempts per email across this whole file.
  it.each(['LIN@LARKSPUR.TEST', 'Lin@Larkspur.test', '  lin@larkspur.test  '])(
    'given the email typed as %j, signs in',
    async (email: string) => {
      await createUser({ email: 'lin@larkspur.test', passwordHash: await hashPassword('s3cret-pass') });

      await api().post('/sessions').send({ email, password: 's3cret-pass' }).expect(201);
    },
  );
});

describe('DELETE /sessions/:id', () => {
  it('removes the session, so its header stops working', async () => {
    const { session, header } = await signedIn();

    await api().delete(`/sessions/${session.id}`).expect(204);

    expect(await db.select().from(sessions).where(eq(sessions.id, session.id))).toHaveLength(0);
    await api().post('/clients').set(header).send({}).expect(401);
  });

  it('given an unknown session, responds 404', async () => {
    await api().delete('/sessions/6f1c2f0e-8f3b-4d57-9a38-3f1d2f9a0c11').expect(404);
  });
});

describe('session on writes', () => {
  it('given an expired session, responds 401', async () => {
    const { session, header } = await signedIn();
    await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.id, session.id));

    await api().post('/clients').set(header).send({}).expect(401);
  });
});
