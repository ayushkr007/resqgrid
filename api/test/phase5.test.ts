import { describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { EnvelopeErr, SEED, routes, type RouteKey } from '@resqgrid/contracts';
import { createApp } from '../src/app';
import { openDb, type DB } from '../src/db/connection';
import { migrate, MIGRATIONS_DIR } from '../src/db/migrate';
import { seedDemo } from '../src/db/seedData';
import { createAnthropicDrafter, DEFAULT_AI_MODEL, type DraftRow, type GuidanceDrafter } from '../src/services/ai';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { testConfig, testDb } from './helpers';

const BASE = '/api/v1';
const FAST = { BCRYPT_COST: '4', PUBLIC_AUTH_IP_LIMIT: '100000' };
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const errOf = (res: request.Response) => EnvelopeErr.parse(res.body).error;

function data<K extends RouteKey>(key: K, res: request.Response) {
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return routes[key].res.parse(res.body.data) as never;
}

async function staff(app: Express, identifier: string): Promise<string> {
  const res = await request(app).post(`${BASE}/auth/demo-switch`).send({ identifier });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.data.token as string;
}

const ITEMS: DraftRow[] = [
  { phase: 'before', profileKey: 'general', titleEn: 'This is a drill: get ready', bodyEn: 'Pack documents and water.', titleOr: 'ଏହା ଅଭ୍ୟାସ', bodyOr: 'ଦସ୍ତାବିଜ ଓ ପାଣି ରଖନ୍ତୁ।' },
  { phase: 'before', profileKey: 'fisherfolk', titleEn: 'Do not go to sea', bodyEn: 'Bring boats ashore.', titleOr: 'ସମୁଦ୍ରକୁ ଯାଆନ୍ତୁ ନାହିଁ', bodyOr: 'ଡଙ୍ଗା କୂଳକୁ ଆଣନ୍ତୁ।' },
  { phase: 'before', profileKey: 'elderly', titleEn: 'Ask for help early', bodyEn: 'Tell the volunteer now.', titleOr: 'ଆଗରୁ ସାହାଯ୍ୟ ମାଗନ୍ତୁ', bodyOr: 'ସ୍ୱେଚ୍ଛାସେବୀଙ୍କୁ ଜଣାନ୍ତୁ।' },
];

class FakeDrafter implements GuidanceDrafter {
  calls = 0;
  lastInput: unknown;
  constructor(private readonly behave: () => Promise<DraftRow[]> = async () => ITEMS) {}
  async draft(input: unknown) {
    this.calls++;
    this.lastInput = input;
    return this.behave();
  }
}

function setup(opts: { provider?: 'none' | 'anthropic'; drafter?: GuidanceDrafter } = {}) {
  const db = testDb();
  const cfg = testConfig({ ...FAST, AI_PROVIDER: opts.provider ?? 'anthropic' });
  return { db, app: createApp({ db, cfg, drafter: opts.drafter }) };
}

const guidanceRows = (db: DB) =>
  db.prepare('SELECT ai_drafted, reviewed_at, lang, profile_key FROM guidance_items WHERE alert_id = ?').all(SEED.alertDraft) as {
    ai_drafted: number; reviewed_at: number | null; lang: string; profile_key: string;
  }[];

// ── AI guidance draft ────────────────────────────────────────────────────────
describe('draftGuidance', () => {
  it('AI_PROVIDER=none → 409 with a clear message; nothing changes', async () => {
    const { app, db } = setup({ provider: 'none' });
    const deoc = await staff(app, 'deoc@demo');
    const before = guidanceRows(db).length;
    const res = await request(app).post(`${BASE}/alerts/${SEED.alertDraft}/guidance/draft`).set(auth(deoc));
    expect(res.status).toBe(409);
    expect(errOf(res).message).toBe('AI drafting is not enabled — pre-written guidance is used');
    expect(guidanceRows(db).length).toBe(before);
  });

  it('only deoc_officer may draft (collector → 403)', async () => {
    const { app } = setup({ drafter: new FakeDrafter() });
    const collector = await staff(app, 'collector@demo');
    const res = await request(app).post(`${BASE}/alerts/${SEED.alertDraft}/guidance/draft`).set(auth(collector));
    expect(res.status).toBe(403);
  });

  it('non-draft alert → 409 and the AI is not called', async () => {
    const fake = new FakeDrafter();
    const { app } = setup({ drafter: fake });
    const collector = await staff(app, 'collector@demo');
    await request(app).post(`${BASE}/alerts/${SEED.alertDraft}/approve`).set(auth(collector)).expect(200);
    const deoc = await staff(app, 'deoc@demo');
    const res = await request(app).post(`${BASE}/alerts/${SEED.alertDraft}/guidance/draft`).set(auth(deoc));
    expect(res.status).toBe(409);
    expect(errOf(res).message).toBe('Only drafts can be drafted with AI');
    expect(fake.calls).toBe(0);
  });

  it('stores 2 rows per item (en + or) unreviewed, replaces earlier unreviewed AI rows, keeps human rows', async () => {
    const fake = new FakeDrafter();
    const { app, db } = setup({ drafter: fake });
    const deoc = await staff(app, 'deoc@demo');
    const human = guidanceRows(db).filter((g) => g.ai_drafted === 0).length;
    expect(human).toBe(4);

    const first = data('draftGuidance', await request(app).post(`${BASE}/alerts/${SEED.alertDraft}/guidance/draft`).set(auth(deoc))) as {
      aiDrafted: boolean; reviewedBy: string | null; reviewedAt: number | null; lang: string;
    }[];
    expect(first).toHaveLength(ITEMS.length * 2);
    expect(first.every((g) => g.aiDrafted && g.reviewedBy === null && g.reviewedAt === null)).toBe(true);
    expect(first.filter((g) => g.lang === 'or')).toHaveLength(ITEMS.length);
    // The drafter got the official alert fields, IST times and village names — no personal data.
    expect(fake.lastInput).toMatchObject({ severity: 'severe', villages: expect.arrayContaining(['Arakhakuda']) });
    expect(JSON.stringify(fake.lastInput)).toMatch(/IST/);

    // Drafting again replaces the unreviewed AI rows, never the human ones.
    await request(app).post(`${BASE}/alerts/${SEED.alertDraft}/guidance/draft`).set(auth(deoc)).expect(200);
    const rows = guidanceRows(db);
    expect(rows.filter((g) => g.ai_drafted === 0)).toHaveLength(human);
    expect(rows.filter((g) => g.ai_drafted === 1)).toHaveLength(ITEMS.length * 2);
    const audit = db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'guidance.ai_draft'").get() as { n: number };
    expect(audit.n).toBe(2);
  });

  it('approve is blocked until every AI row is reviewed, then works', async () => {
    const { app } = setup({ drafter: new FakeDrafter() });
    const deoc = await staff(app, 'deoc@demo');
    const drafted = data('draftGuidance', await request(app).post(`${BASE}/alerts/${SEED.alertDraft}/guidance/draft`).set(auth(deoc))) as {
      id: string; phase: string; profileKey: string; lang: string; title: string; body: string;
    }[];
    const collector = await staff(app, 'collector@demo');
    const blocked = await request(app).post(`${BASE}/alerts/${SEED.alertDraft}/approve`).set(auth(collector));
    expect(blocked.status).toBe(409);
    expect(errOf(blocked).message).toBe('Review all AI-drafted guidance first');

    for (const g of drafted) {
      await request(app).put(`${BASE}/guidance/${g.id}`).set(auth(deoc))
        .send({ phase: g.phase, profileKey: g.profileKey, lang: g.lang, title: g.title, body: g.body }).expect(200);
    }
    const ok = data('approveAlert', await request(app).post(`${BASE}/alerts/${SEED.alertDraft}/approve`).set(auth(collector))) as { status: string };
    expect(ok.status).toBe('approved');
  });

  it('drafter connection failure → 500 with the fallback message; nothing stored', async () => {
    const fake = new FakeDrafter(async () => { throw new Anthropic.APIConnectionError({ message: 'socket hang up' }); });
    const { app, db } = setup({ drafter: fake });
    const deoc = await staff(app, 'deoc@demo');
    const before = guidanceRows(db).length;
    const res = await request(app).post(`${BASE}/alerts/${SEED.alertDraft}/guidance/draft`).set(auth(deoc));
    expect(res.status).toBe(500);
    expect(errOf(res).message).toBe('AI service unreachable — use pre-written guidance');
    expect(guidanceRows(db).length).toBe(before);
  });

  it('drafter rate-limited → 429 RATE_LIMIT', async () => {
    const fake = new FakeDrafter(async () => {
      throw new Anthropic.RateLimitError(429, { type: 'error' }, 'slow down', new Headers());
    });
    const { app } = setup({ drafter: fake });
    const deoc = await staff(app, 'deoc@demo');
    const res = await request(app).post(`${BASE}/alerts/${SEED.alertDraft}/guidance/draft`).set(auth(deoc));
    expect(res.status).toBe(429);
    expect(errOf(res).code).toBe('RATE_LIMIT');
  });
});

// ── the real drafter, with a fake SDK client (no network) ───────────────────
describe('createAnthropicDrafter', () => {
  const input = {
    title: 'Cyclone Daya (SIMULATED)', titleOr: 'ଦୟା', severity: 'severe', originalText: 'SIMULATED DRILL.',
    issuedAt: '12 Dec 10:00 IST', expiresAt: '13 Dec 10:00 IST', villages: ['Arakhakuda'],
  };
  function fakeClient(response: unknown) {
    const calls: Record<string, unknown>[] = [];
    const client = { beta: { messages: { parse: async (p: Record<string, unknown>) => { calls.push(p); return response; } } } };
    return { client: client as unknown as Anthropic, calls };
  }
  const cfg = () => testConfig({ AI_PROVIDER: 'anthropic' });

  it('sends the documented request shape: default model, refusal fallback, medium effort, structured output', async () => {
    const { client, calls } = fakeClient({ stop_reason: 'end_turn', parsed_output: { items: ITEMS } });
    const items = await createAnthropicDrafter(cfg(), client).draft(input);
    expect(items).toEqual(ITEMS);
    const p = calls[0]!;
    expect(p.model).toBe(DEFAULT_AI_MODEL);
    expect(p.max_tokens).toBe(16000);
    expect(p.betas).toEqual(['server-side-fallback-2026-07-01']);
    expect(p.fallbacks).toBe('default');
    expect((p.output_config as { effort: string; format: unknown }).effort).toBe('medium');
    expect((p.output_config as { format: unknown }).format).toBeTruthy();
    expect(p).not.toHaveProperty('thinking');
    expect(p).not.toHaveProperty('temperature');
    expect(JSON.stringify(p.messages)).toContain('SIMULATED DRILL.');
  });

  it('AI_MODEL overrides the model', async () => {
    const { client, calls } = fakeClient({ stop_reason: 'end_turn', parsed_output: { items: ITEMS } });
    await createAnthropicDrafter(testConfig({ AI_PROVIDER: 'anthropic', AI_MODEL: 'claude-sonnet-5-5' }), client).draft(input);
    expect(calls[0]!.model).toBe('claude-sonnet-5-5');
  });

  it('refusal → 409 "AI declined…" (checked before reading output)', async () => {
    const { client } = fakeClient({ stop_reason: 'refusal', parsed_output: { items: ITEMS } });
    await expect(createAnthropicDrafter(cfg(), client).draft(input)).rejects.toMatchObject({
      code: 'CONFLICT', message: 'AI declined this request; write the guidance by hand.',
    });
  });

  it('no parsed output → SERVER "AI returned no usable draft"', async () => {
    const { client } = fakeClient({ stop_reason: 'end_turn', parsed_output: null });
    await expect(createAnthropicDrafter(cfg(), client).draft(input)).rejects.toMatchObject({
      code: 'SERVER', message: 'AI returned no usable draft',
    });
  });

  it('refusal through the route → 409 with the same message', async () => {
    const { client } = fakeClient({ stop_reason: 'refusal', parsed_output: null });
    const { app } = setup({ drafter: createAnthropicDrafter(cfg(), client) });
    const deoc = await staff(app, 'deoc@demo');
    const res = await request(app).post(`${BASE}/alerts/${SEED.alertDraft}/guidance/draft`).set(auth(deoc));
    expect(res.status).toBe(409);
    expect(errOf(res).message).toBe('AI declined this request; write the guidance by hand.');
  });
});

// ── shelter nudge ─────────────────────────────────────────────────────────────
describe('nudgeShelter', () => {
  const upd = () => ({
    clientId: crypto.randomUUID(), shelterId: SEED.shelterA, occupancy: 120,
    supplies: { food: 'ok', water: 'ok', med: 'ok', power: 'ok', toilets: 'ok' },
    readiness: { doors: true, generator: true, firstAid: true },
  });

  it('records the request, refuses a second within 10 min, and a shelter update keeps it', async () => {
    const { app, db } = setup({ provider: 'none' });
    const deoc = await staff(app, 'deoc@demo');
    const before = data('getShelter', await request(app).get(`${BASE}/shelters/${SEED.shelterA}`)) as { lastNudgedAt: number | null };
    expect(before.lastNudgedAt).toBeNull();

    const sent = data('nudgeShelter', await request(app).post(`${BASE}/shelters/${SEED.shelterA}/nudge`).set(auth(deoc))) as { sent: boolean };
    expect(sent.sent).toBe(true);
    const after = data('getShelter', await request(app).get(`${BASE}/shelters/${SEED.shelterA}`)) as { lastNudgedAt: number | null };
    expect(after.lastNudgedAt).toBeGreaterThan(0);
    expect((db.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action = 'shelter.nudge'").get() as { n: number }).n).toBe(1);

    const again = await request(app).post(`${BASE}/shelters/${SEED.shelterA}/nudge`).set(auth(deoc));
    expect(again.status).toBe(409);
    expect(errOf(again).message).toMatch(/^Already asked \d+ min ago$/);

    // The manager updates: lastNudgedAt stays, lastVerifiedAt moves past it (request answered).
    const mgr = await staff(app, 'shelter@demo');
    const s = data('updateShelter', await request(app).post(`${BASE}/shelters/${SEED.shelterA}/update`).set(auth(mgr)).send(upd())) as {
      lastNudgedAt: number; lastVerifiedAt: number;
    };
    expect(s.lastNudgedAt).toBe(after.lastNudgedAt);
    expect(s.lastVerifiedAt).toBeGreaterThanOrEqual(s.lastNudgedAt);

    // Older than 10 minutes → may ask again.
    db.prepare('UPDATE shelters SET last_nudged_at = ? WHERE id = ?').run(Date.now() - 11 * 60_000, SEED.shelterA);
    await request(app).post(`${BASE}/shelters/${SEED.shelterA}/nudge`).set(auth(deoc)).expect(200);
  });

  it('roles and area: volunteer 403; officer of another block cannot see the shelter', async () => {
    const { app, db } = setup({ provider: 'none' });
    const vol = await staff(app, 'volunteer@demo');
    expect((await request(app).post(`${BASE}/shelters/${SEED.shelterA}/nudge`).set(auth(vol))).status).toBe(403);

    db.prepare("INSERT INTO blocks (id, district_id, name, name_or) VALUES ('blk-x', ?, 'X block', 'X')").run(SEED.district);
    const hash = (db.prepare("SELECT password_hash FROM users WHERE identifier = 'block@demo'").get() as { password_hash: string }).password_hash;
    db.prepare(`INSERT INTO users (id, identifier, name, password_hash, role, jurisdiction_type, jurisdiction_id, created_at)
                VALUES ('usr-bx', 'bx@demo', 'Block X', ?, 'block_officer', 'block', 'blk-x', ?)`).run(hash, Date.now());
    const bx = await staff(app, 'bx@demo');
    const res = await request(app).post(`${BASE}/shelters/${SEED.shelterA}/nudge`).set(auth(bx));
    expect(res.status).toBe(404);
  });
});

// ── migration 002 on an existing 001 database ────────────────────────────────
describe('migration 002_shelter_nudge', () => {
  it('upgrades a database created with 001 only; existing shelters read lastNudgedAt null', async () => {
    const db = openDb(':memory:');
    db.exec('CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, name TEXT NOT NULL, applied_at INTEGER NOT NULL)');
    db.exec(readFileSync(join(MIGRATIONS_DIR, '001_init.sql'), 'utf8'));
    db.prepare('INSERT INTO schema_migrations VALUES (1, ?, ?)').run('001_init.sql', Date.now());
    const cols0 = (db.prepare('PRAGMA table_info(shelters)').all() as { name: string }[]).map((c) => c.name);
    expect(cols0).not.toContain('last_nudged_at');

    expect(migrate(db)).toBe('002_shelter_nudge.sql');
    const cols1 = (db.prepare('PRAGMA table_info(shelters)').all() as { name: string }[]).map((c) => c.name);
    expect(cols1).toContain('last_nudged_at');

    seedDemo(db, { bcryptCost: 4 });
    const app = createApp({ db, cfg: testConfig({ AI_PROVIDER: 'none' }) });
    const list = data('listShelters', await request(app).get(`${BASE}/shelters`)) as { lastNudgedAt: number | null }[];
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((s) => s.lastNudgedAt === null)).toBe(true);
  });
});
