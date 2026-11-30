import { randomBytes } from 'node:crypto';
import { eq, ne } from 'drizzle-orm';
import { nextCode } from '../../common/codes.js';
import { DEMO_USER_EMAIL } from '../../users/demo-user.js';
import { ROLES, type Role } from '../../users/roles.js';
import { hashPassword } from '../../users/password.js';
import type { Tx } from '../db.js';
import { buildingCodes, itemLocations, users, warehouseCodes } from '../schema.js';

export { DEMO_USER_EMAIL };

type Person = { first: string; last: string; roles: Role[]; title: string; location: string };

const OFFICE = 'Corporate office';
const RENO = 'Reno Distribution Center';
const SALT_LAKE = 'Salt Lake Cross-Dock';

const staff = (first: string, last: string, role: Role, title: string, location: string): Person => ({
  first,
  last,
  roles: [role],
  title,
  location,
});

const STAFF: Person[] = [
  staff('Marcus', 'Webb', 'Operations Management', 'Operations manager', OFFICE),
  staff('Priya', 'Nair', 'Warehouse Management', 'Warehouse manager', RENO),
  staff('Gareth', 'Lindqvist', 'Warehouse Management', 'Warehouse manager', SALT_LAKE),
  staff('Dana', 'Kowalski', 'Dispatcher', 'Dispatcher', OFFICE),
  staff('Luis', 'Ortega', 'Accounting Operations', 'Accounting specialist', OFFICE),
  staff('Hannah', 'Cho', 'Accounting Management', 'Accounting manager', OFFICE),
  staff('Tessa', 'Ruiz', 'Customer Service', 'Customer support specialist', 'Remote'),
  staff('Omar', 'Haddad', 'Customer Service', 'Customer support specialist', 'Remote'),
  staff('Ben', 'Carter', 'Warehouse', 'Shift lead', RENO),
  staff('Alina', 'Petrov', 'Warehouse', 'Receiving clerk', RENO),
  staff('Jamal', 'Brooks', 'Warehouse', 'Forklift operator', RENO),
  staff('Sofia', 'Marin', 'Warehouse', 'Picker / packer', RENO),
  staff('Kenji', 'Tanaka', 'Warehouse', 'Dock loader', RENO),
  staff('Rosa', 'Delgado', 'Warehouse', 'Shift lead', SALT_LAKE),
  staff('Evan', 'Holt', 'Warehouse', 'Inventory control specialist', SALT_LAKE),
  staff('Mei', 'Lin', 'Warehouse', 'Picker / packer', SALT_LAKE),
  staff('Tobias', 'Reed', 'Warehouse', 'Forklift operator', SALT_LAKE),
  staff('Nadia', 'Farouk', 'Warehouse', 'Dock loader', SALT_LAKE),
  { first: 'Demo', last: 'User', roles: [...ROLES], title: 'Demo user', location: OFFICE },
];

const email = ({ first, last, roles }: Person) =>
  roles.length === ROLES.length ? DEMO_USER_EMAIL : `${first}.${last}@larkspurfreight.test`.toLowerCase();

/** A hash of a password nobody ever sees: seeded users can't be logged into. */
const unknowablePasswordHash = () => hashPassword(randomBytes(24).toString('hex'));

export async function seedUsers(tx: Tx) {
  const rows = await Promise.all(
    STAFF.map(async (p, i) => ({
      firstName: p.first,
      lastName: p.last,
      email: email(p),
      roles: p.roles,
      title: p.title,
      location: p.location,
      phone: `555-01${String(i).padStart(2, '0')}`,
      passwordHash: await unknowablePasswordHash(),
    })),
  );
  const all = await tx.insert(users).values(rows).returning();
  const demo = all.find((u) => u.email === DEMO_USER_EMAIL)!;
  // Everyone else, managers included, is the Demo User's direct report.
  await tx.update(users).set({ managerId: demo.id }).where(ne(users.id, demo.id));
  const withRole = (role: Role) => all.filter((u) => u.roles.length === 1 && u.roles[0] === role);
  return {
    all,
    demo,
    /** One per site, in the same order as SITES. */
    warehouseManagers: withRole('Warehouse Management'),
    dispatcher: withRole('Dispatcher')[0],
    customerService: withRole('Customer Service'),
    warehouseStaff: withRole('Warehouse'),
  };
}

/** Site A has a single building; site B has three, so the UI can show both layouts. */
const SITES = [
  {
    name: 'Reno Distribution Center', phone: '775-555-0141', address: '1200 Depot Way', city: 'Reno', state: 'NV', zip: '89502',
    buildings: [{ name: 'Main building', type: 'storage' as const, locations: 8 }],
  },
  {
    name: 'Salt Lake Cross-Dock', phone: '801-555-0172', address: '455 Rail Spur Rd', city: 'Salt Lake City', state: 'UT', zip: '84104',
    buildings: [
      { name: 'Cold storage', type: 'storage' as const, locations: 4 },
      { name: 'General goods', type: 'storage' as const, locations: 4 },
      { name: 'Cross-dock', type: 'transport' as const, locations: 4 },
    ],
  },
];

/** `managers[i]` runs `SITES[i]`. Codes follow the same A1, A2, ... sequence the API generates. */
export async function seedWarehouses(tx: Tx, managers: { id: string }[]) {
  const nextSiteCode = codeSequence();
  const nextBuildingCode = codeSequence();
  const nextLocationCode = codeSequence();

  const warehouses = await tx
    .insert(warehouseCodes)
    .values(SITES.map(({ buildings: _b, ...site }, i) => ({ ...site, code: nextSiteCode(), managerId: managers[i].id })))
    .returning();

  const buildings = [];
  const locations = [];
  for (const [i, site] of SITES.entries()) {
    const warehouse = warehouses[i];
    const inserted = await tx
      .insert(buildingCodes)
      .values(site.buildings.map(({ locations: _l, ...b }) => ({ ...b, code: nextBuildingCode(), warehouseId: warehouse.id })))
      .returning();
    buildings.push(...inserted.map((b) => ({ ...b, warehouse })));
    for (const [j, building] of inserted.entries()) {
      const rows = Array.from({ length: site.buildings[j].locations }, () => ({ code: nextLocationCode(), buildingId: building.id }));
      locations.push(...(await tx.insert(itemLocations).values(rows).returning()));
    }
  }
  return { warehouses, buildings, locations };
}

/** A counter that hands out A1, A2, ... one per call. */
function codeSequence() {
  let last: string | undefined;
  return () => (last = nextCode(last));
}

/** Each item gets one location; there are a few spare. */
export async function assignItemLocations(tx: Tx, itemIds: number[], locations: { id: number }[]) {
  for (const [i, itemId] of itemIds.entries()) {
    await tx.update(itemLocations).set({ itemId }).where(eq(itemLocations.id, locations[i].id));
  }
}
