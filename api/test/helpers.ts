import { loadConfig, type Config } from '../src/config';
import { openDb, type DB } from '../src/db/connection';
import { migrate } from '../src/db/migrate';
import { seedDemo } from '../src/db/seedData';

export function testConfig(overrides: Record<string, string> = {}): Config {
  return loadConfig({ ...process.env, ...overrides });
}

/** Fresh in-memory database, migrated and (by default) seeded with the demo data. */
export function testDb(opts: { seed?: boolean } = {}): DB {
  const db = openDb(':memory:');
  migrate(db);
  if (opts.seed !== false) seedDemo(db, { bcryptCost: 4 });
  return db;
}

export const DEVICE_A = '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f';
export const DEVICE_B = '7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9d0e';
