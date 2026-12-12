// `npm run seed -w api`: wipes the demo database and loads fresh demo data.
import { existsSync, rmSync } from 'node:fs';
import { DEMO_STAFF_ACCOUNTS, DEMO_CITIZEN_PHONES } from '@resqgrid/contracts';
import { config } from '../config';
import { openDb } from './connection';
import { migrate } from './migrate';
import { DEMO_PASSWORD, seedDemo } from './seedData';

const cfg = config();
if (cfg.NODE_ENV === 'production') {
  console.error('Refusing to seed: NODE_ENV=production. The seed deletes the database.');
  process.exit(1);
}

const path = cfg.DATABASE_URL;
if (path !== ':memory:') {
  for (const f of [path, `${path}-wal`, `${path}-shm`]) if (existsSync(f)) rmSync(f);
}

const db = openDb(path);
migrate(db, console.log);
const summary = seedDemo(db, { bcryptCost: cfg.BCRYPT_COST });
db.close();

console.log(`\nSeeded ${path}`);
console.log(
  `  ${summary.users} staff, ${summary.citizens} citizen, ${summary.villages} villages, ` +
    `${summary.shelters} shelter, ${summary.alerts} draft alert, ${summary.guidance} guidance items`,
);
console.log(`\nDemo staff accounts (password: ${DEMO_PASSWORD}, demo database only):`);
for (const a of DEMO_STAFF_ACCOUNTS) console.log(`  ${a.identifier.padEnd(16)} ${a.label}`);
console.log(`\nDemo citizen: ${DEMO_CITIZEN_PHONES.returning} (returning), ${DEMO_CITIZEN_PHONES.fresh} (free for live sign-up)`);
console.log('Village names and coordinates are PROVISIONAL until verified (docs/DECISIONS.md, D7).\n');
