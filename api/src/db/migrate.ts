import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { DB } from './connection';

export const MIGRATIONS_DIR = fileURLToPath(new URL('../../migrations/', import.meta.url));

/**
 * Applies every migrations/NNN_name.sql not yet recorded in schema_migrations, in order,
 * each in its own transaction. Throws (and so crashes the server on boot) if one fails.
 * Returns the name of the latest applied migration.
 */
export function migrate(db: DB, log: (msg: string) => void = () => {}): string | null {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version    INTEGER PRIMARY KEY,
    name       TEXT NOT NULL,
    applied_at INTEGER NOT NULL
  )`);

  const applied = new Set(
    (db.prepare('SELECT version FROM schema_migrations').all() as { version: number }[]).map((r) => r.version),
  );
  const files = readdirSync(MIGRATIONS_DIR).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();

  for (const file of files) {
    const version = Number.parseInt(file.split('_')[0]!, 10);
    if (applied.has(version)) continue;
    const sql = readFileSync(join(MIGRATIONS_DIR, file), 'utf8');
    try {
      db.transaction(() => {
        db.exec(sql);
        db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(version, file, Date.now());
      })();
    } catch (e) {
      throw new Error(`Migration ${file} failed: ${(e as Error).message}`);
    }
    log(`Applied migration ${file}`);
  }
  return latestMigration(db);
}

export function latestMigration(db: DB): string | null {
  const row = db.prepare('SELECT name FROM schema_migrations ORDER BY version DESC LIMIT 1').get() as { name: string } | undefined;
  return row?.name ?? null;
}

// Runnable directly: `tsx src/db/migrate.ts`
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { openDb } = await import('./connection');
  const { config } = await import('../config');
  const db = openDb(config().DATABASE_URL);
  const latest = migrate(db, console.log);
  console.log(`Database at ${config().DATABASE_URL} is on ${latest ?? 'no migrations'}`);
  db.close();
}
