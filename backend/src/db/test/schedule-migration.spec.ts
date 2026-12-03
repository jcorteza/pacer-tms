import { cpSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { adminUrl, testDatabaseUrl } from './test-database-url.js';

/** Upgrading a database that already has users and sites, as a developer's will. */
const DATABASE = 'pacer_test_migration';
const LAST_BEFORE_SCHEDULE = '20261201001015_lowercase_emails';

const urlOf = (database: string) => {
  const next = new URL(testDatabaseUrl());
  next.pathname = `/${database}`;
  return next.toString();
};

let pool: pg.Pool;
let oldMigrations: string;

async function admin(query: string) {
  const client = new pg.Client({ connectionString: adminUrl() });
  await client.connect();
  await client.query(query);
  await client.end();
}

/** A throwaway database as it was before the schedule work. */
async function databaseBeforeSchedule(database: string) {
  await admin(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
  await admin(`CREATE DATABASE ${database}`);
  const client = new pg.Pool({ connectionString: urlOf(database) });
  await migrate(drizzle({ client }), { migrationsFolder: oldMigrations });
  return client;
}

async function dropDatabase(client: pg.Pool, database: string) {
  await client.end();
  await admin(`DROP DATABASE IF EXISTS ${database} WITH (FORCE)`);
}

/** Sites as [code, name, state], all run by one manager. */
async function insertSites(client: pg.Pool, sites: [string, string, string][]) {
  const { rows } = await client.query(`
    insert into users (first_name, last_name, email, title, location, password_hash, roles)
    values ('Manny', 'Ger', 'manager@x.test', 'T', 'Corporate office', 'h', '{Warehouse Management}') returning id`);
  for (const [code, name, state] of sites) {
    await client.query(
      `insert into warehouse_codes (code, name, manager_id, phone, address, city, state, zip)
       values ($1, $2, $3, '1', 'a', 'c', $4, '00000')`,
      [code, name, rows[0].id, state],
    );
  }
}

beforeAll(async () => {
  oldMigrations = mkdtempSync(join(tmpdir(), 'pacer-migrations-'));
  for (const name of readdirSync('./drizzle').filter((n) => n <= LAST_BEFORE_SCHEDULE)) {
    cpSync(join('./drizzle', name), join(oldMigrations, name), { recursive: true });
  }
  pool = await databaseBeforeSchedule(DATABASE);

  await insertSites(pool, [
    ['A1', 'Reno Distribution Center', 'NV'],
    ['A2', 'Salt Lake Cross-Dock', 'UT'],
    ['A3', 'Columbus Hub', 'OH'],
  ]);
  await pool.query(`
    insert into users (first_name, last_name, email, title, location, password_hash, roles) values
      ('Ren', 'O', 'reno@x.test', 'T', 'Reno Distribution Center', 'h', '{Warehouse}'),
      ('Salt', 'Lake', 'saltlake@x.test', 'T', 'Salt Lake Cross-Dock', 'h', '{Warehouse}'),
      ('Remy', 'Mote', 'remote@x.test', 'T', 'Remote', 'h', '{Warehouse}')`);

  await migrate(drizzle({ client: pool }), { migrationsFolder: './drizzle' });
}, 60_000);

afterAll(async () => {
  await dropDatabase(pool, DATABASE);
  rmSync(oldMigrations, { recursive: true, force: true });
});

describe('the schedule migration', () => {
  it('gives existing sites a time zone by state', async () => {
    const { rows } = await pool.query('select state, timezone from warehouse_codes order by code');

    expect(rows).toEqual([
      { state: 'NV', timezone: 'America/Los_Angeles' },
      { state: 'UT', timezone: 'America/Denver' },
      { state: 'OH', timezone: 'America/New_York' },
    ]);
  });

  it('turns a location matching a site into that warehouse, and anything else into the corporate office', async () => {
    const { rows } = await pool.query(`
      select u.email, w.name from users u left join warehouse_codes w on w.id = u.warehouse_id order by u.email`);

    expect(rows).toEqual([
      { email: 'manager@x.test', name: null },
      { email: 'remote@x.test', name: null },
      { email: 'reno@x.test', name: 'Reno Distribution Center' },
      { email: 'saltlake@x.test', name: 'Salt Lake Cross-Dock' },
    ]);
  });

  it('removes the location column', async () => {
    const { rows } = await pool.query(
      "select column_name from information_schema.columns where table_name = 'users' and column_name = 'location'",
    );

    expect(rows).toEqual([]);
  });
});

describe('the schedule migration, given a site whose state is not a US state', () => {
  const BAD = 'pacer_test_migration_bad_state';

  it.each(['PR', 'NX', 'nv'])('fails naming %j, and leaves the database as it was', async (state) => {
    const bad = await databaseBeforeSchedule(BAD);
    try {
      await insertSites(bad, [['A1', 'Somewhere', state]]);

      await expect(migrate(drizzle({ client: bad }), { migrationsFolder: './drizzle' })).rejects.toMatchObject({
        cause: { message: expect.stringContaining(state) },
      });

      const { rows } = await bad.query(
        "select column_name from information_schema.columns where table_name = 'warehouse_codes' and column_name = 'timezone'",
      );
      expect(rows).toEqual([]);
    } finally {
      await dropDatabase(bad, BAD);
    }
  }, 60_000);
});
