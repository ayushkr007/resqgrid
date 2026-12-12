// Dev-only smoke test for the real AI guidance drafter (Claude via the Anthropic SDK).
// It makes ONE paid API call and prints the drafted cards; it does not write to the database.
//
// Needs a key: set AI_API_KEY (or ANTHROPIC_API_KEY) in api/.env. AI_PROVIDER does not need to be set.
// Run from api/:  npx tsx --env-file-if-exists=.env scripts/ai-smoke.ts
import { SEED } from '@resqgrid/contracts';
import { loadConfig } from '../src/config';
import { openDb } from '../src/db/connection';
import { createAnthropicDrafter, DEFAULT_AI_MODEL, mapAiError } from '../src/services/ai';
import { istDateTime } from '../src/services/time';

const cfg = loadConfig();
const db = openDb(cfg.DATABASE_URL);
const alert = db.prepare('SELECT * FROM alerts WHERE id = ?').get(SEED.alertDraft) as
  | { title: string; title_or: string; severity: string; original_text: string; issued_at: number; expires_at: number }
  | undefined;
if (!alert) {
  console.error(`Seeded alert ${SEED.alertDraft} not found in ${cfg.DATABASE_URL}. Run: npm run seed`);
  process.exit(1);
}
const villages = (db.prepare(`SELECT v.name FROM alert_targets t JOIN villages v ON v.id = t.village_id
  WHERE t.alert_id = ? ORDER BY v.name`).all(SEED.alertDraft) as { name: string }[]).map((v) => v.name);

console.log(`Drafting guidance with ${cfg.AI_MODEL || DEFAULT_AI_MODEL} for "${alert.title}"…`);
try {
  const items = await createAnthropicDrafter(cfg).draft({
    title: alert.title,
    titleOr: alert.title_or,
    severity: alert.severity,
    originalText: alert.original_text,
    issuedAt: `${istDateTime(alert.issued_at)} IST`,
    expiresAt: `${istDateTime(alert.expires_at)} IST`,
    villages,
  });
  for (const [i, it] of items.entries()) {
    console.log(`\n${i + 1}. [${it.phase} · ${it.profileKey}]`);
    console.log(`   EN: ${it.titleEn} — ${it.bodyEn}`);
    console.log(`   OR: ${it.titleOr} — ${it.bodyOr}`);
  }
  console.log(`\n${items.length} cards. Nothing was saved.`);
} catch (e) {
  const mapped = mapAiError(e) as Error;
  console.error(`Failed: ${mapped.message}`);
  process.exitCode = 1;
} finally {
  db.close();
}
