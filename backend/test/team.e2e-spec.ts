import type { INestApplication } from '@nestjs/common';
import { closeDatabase, createUser, createWarehouse, resetDatabase } from '../src/db/test/helpers.js';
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
      roles: ['Warehouse' as const],
    };
    const reportee = await createUser({ ...details, managerId: user.id, settings: { theme: 'dark' } });

    const res = await api().get('/team').set(header).expect(200);

    expect(res.body.data).toEqual([{ id: reportee.id, ...details, location: 'Corporate office', warehouseId: null }]);
  });

  it("gives a reportee's warehouse by id and name, telling apart two with the same name", async () => {
    const { user, header } = await signedIn({ roles: ['Warehouse Management'] });
    const first = await createWarehouse('A1', { name: 'Reno' });
    const second = await createWarehouse('A2', { name: 'Reno' });
    await createUser({ lastName: 'Bello', managerId: user.id, warehouseId: first.id });
    await createUser({ lastName: 'Park', managerId: user.id, warehouseId: second.id });

    const res = await api().get('/team').set(header).expect(200);

    expect(res.body.data).toMatchObject([
      { lastName: 'Bello', warehouseId: first.id, location: 'Reno' },
      { lastName: 'Park', warehouseId: second.id, location: 'Reno' },
    ]);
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
