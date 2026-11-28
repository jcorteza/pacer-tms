import type { INestApplication } from '@nestjs/common';
import { DEMO_USER_EMAIL } from '../src/db/seed/people.js';
import { closeDatabase, createUser, resetDatabase } from '../src/db/test/helpers.js';
import { ROLES, type Role } from '../src/users/roles.js';
import { apiClient, createTestApp, signedIn } from './support/app.js';

let app: INestApplication;
const api = () => apiClient(app);

/** The rule under test, written out here rather than imported so the spec states it independently. */
const TEAM_ROLES: Role[] = ['Warehouse Management', 'Operations Management'];
const OTHER_ROLES = ROLES.filter((role) => !TEAM_ROLES.includes(role));

const lastNames = (body: { data: { lastName: string }[] }) => body.data.map((p) => p.lastName);

beforeAll(async () => {
  app = await createTestApp();
});
afterAll(async () => {
  await app.close();
  await closeDatabase();
});
beforeEach(resetDatabase);

describe('GET /team', () => {
  it.each(TEAM_ROLES)('given %s, lists only the people who report to them, by last name', async (role) => {
    const { user, header } = await signedIn({ roles: [role] });
    const other = await createUser({ lastName: 'Othermanager' });
    await createUser({ lastName: 'Park', managerId: user.id });
    await createUser({ lastName: 'Bello', managerId: user.id });
    await createUser({ lastName: 'Elsewhere', managerId: other.id });
    await createUser({ lastName: 'Unassigned' });

    const res = await api().get('/team').set(header).expect(200);

    expect(res.body).toMatchObject({ page: 1, pageSize: 50, total: 2, totalPages: 1 });
    expect(lastNames(res.body)).toEqual(['Bello', 'Park']);
  });

  it('describes each person with exactly their work details, so no password hash or settings leak', async () => {
    const { user, header } = await signedIn({ roles: ['Warehouse Management'] });
    const details = {
      firstName: 'Jun',
      lastName: 'Park',
      title: 'Dock loader',
      email: 'jun.park@larkspur.test',
      phone: '(312) 555-0148',
      location: 'Central DC',
      roles: ['Warehouse' as const],
    };
    const reportee = await createUser({ ...details, managerId: user.id, settings: { theme: 'dark' } });

    const res = await api().get('/team').set(header).expect(200);

    expect(res.body.data).toEqual([{ id: reportee.id, ...details }]);
  });

  it('given more reportees than fit on a page, serves the rest on the next page', async () => {
    const { user, header } = await signedIn({ roles: ['Operations Management'] });
    for (let i = 0; i < 51; i++) await createUser({ managerId: user.id });

    const res = await api().get('/team').query({ page: 2 }).set(header).expect(200);

    expect(res.body).toMatchObject({ page: 2, total: 51, totalPages: 2 });
    expect(res.body.data).toHaveLength(1);
  });

  it('given a manager with no reportees, returns an empty list', async () => {
    const { header } = await signedIn({ roles: ['Warehouse Management'] });

    const res = await api().get('/team').set(header).expect(200);

    expect(res.body).toMatchObject({ data: [], total: 0 });
  });

  it.each(OTHER_ROLES)('given only %s, responds 403', async (role) => {
    const { header } = await signedIn({ roles: [role] });

    await api().get('/team').set(header).expect(403);
  });

  it('given no session, responds 401', async () => {
    await api().get('/team').expect(401);
  });
});

describe('GET /team in demo mode', () => {
  beforeEach(() => {
    vi.stubEnv('DEMO_MODE', 'true');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const startDemo = async () => {
    const res = await api().post('/sessions').expect(201);
    return { 'x-session-id': res.body.id as string };
  };

  it("shows every demo visitor the seeded Demo User's team, without one visitor taking it from another", async () => {
    const seededDemo = await createUser({ email: DEMO_USER_EMAIL, roles: [...ROLES] });
    await createUser({ lastName: 'Park', managerId: seededDemo.id });

    const first = await startDemo();
    const second = await startDemo();

    for (const header of [first, second]) {
      const res = await api().get('/team').set(header).expect(200);
      expect(lastNames(res.body)).toEqual(['Park']);
    }
  });

  it('given the database was not seeded, shows a demo visitor an empty team', async () => {
    const res = await api().get('/team').set(await startDemo()).expect(200);

    expect(res.body.data).toEqual([]);
  });

  it("does not show the Demo User's team to a manager who is not a demo visitor", async () => {
    const seededDemo = await createUser({ email: DEMO_USER_EMAIL, roles: [...ROLES] });
    await createUser({ managerId: seededDemo.id });
    const { header } = await signedIn({ roles: ['Warehouse Management'] });

    const res = await api().get('/team').set(header).expect(200);

    expect(res.body.data).toEqual([]);
  });
});
