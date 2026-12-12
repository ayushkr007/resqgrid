// `npm run seed -w api`: wipes the demo database and loads fresh demo data.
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
const db = openDb(path);
migrate(db, console.log);

// Empty every table inside the SAME file instead of deleting the file. A running API keeps the
// file open; if the file were deleted and recreated, the API would go on serving the old data.
const tables = (db.prepare(
  "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> 'schema_migrations'",
).all() as { name: string }[]).map((t) => t.name);
db.pragma('foreign_keys = OFF');
db.transaction(() => { for (const t of tables) db.prepare(`DELETE FROM "${t}"`).run(); })();
db.pragma('foreign_keys = ON');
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
