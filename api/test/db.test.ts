import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import bcrypt from 'bcryptjs';
import * as E from '@resqgrid/contracts';
import { MIGRATIONS_DIR, migrate } from '../src/db/migrate';
import { mapCitizen, mapShelter, maskPhone, normalizePhone, type CitizenRow, type ShelterRow } from '../src/db/mappers';
import { DEMO_PASSWORD } from '../src/db/seedData';
import { isWithin, villageIdsIn } from '../src/services/jurisdiction';
import { writeAudit } from '../src/services/audit';
import { createRateLimiter } from '../src/middleware/rateLimit';
import { testDb } from './helpers';

describe('schema CHECK lists equal the contracts enums (no drift)', () => {
  const sql = readFileSync(join(MIGRATIONS_DIR, '001_init.sql'), 'utf8');

  // table.column → contracts enum
  const expected: Record<string, readonly string[]> = {
    'users.role': E.ROLE,
    'users.jurisdiction_type': E.JURISDICTION_TYPE,
    'citizens.lang': E.LANG,
    'citizens.created_via': E.CITIZEN_CREATED_VIA,
    'alerts.severity': E.ALERT_SEVERITY,
    'alerts.status': E.ALERT_STATUS,
    'guidance_items.phase': E.PHASE,
    'guidance_items.profile_key': E.PROFILE_KEY,
    'guidance_items.lang': E.LANG,
    'acknowledgements.source': E.ACK_SOURCE,
    'sos_requests.source': E.SOS_SOURCE,
    'sos_requests.type': E.SOS_TYPE,
    'sos_requests.priority': E.SOS_PRIORITY,
    'sos_requests.status': E.SOS_STATUS,
    'sos_requests.escalated_to': E.ESCALATE_TO,
    'tasks.priority': E.SOS_PRIORITY,
    'tasks.status': E.TASK_STATUS,
    'shelter_needs.status': E.SHELTER_NEED_STATUS,
    'audit_log.actor_kind': [...E.ACTOR_KIND, 'system'],
  };

  // Find every quoted CHECK (col IN ('a','b')) and the table it belongs to.
  const found: Record<string, string[]> = {};
  let table = '';
  for (const line of sql.split('\n')) {
    const t = /^CREATE TABLE (\w+)/.exec(line);
    if (t) table = t[1]!;
    const c = /CHECK \((\w+) IN \(('[^)]*)\)\)/.exec(line);
    if (c) found[`${table}.${c[1]}`] = c[2]!.split(',').map((s) => s.trim().replace(/^'|'$/g, ''));
  }

  it('every string CHECK in the SQL is covered by this test', () => {
    expect(Object.keys(found).sort()).toEqual(Object.keys(expected).sort());
  });
  for (const [key, values] of Object.entries(expected)) {
    it(`${key} matches`, () => expect(found[key]).toEqual([...values]));
  }
});

describe('migrations', () => {
  it('are idempotent', () => {
    const db = testDb({ seed: false });
    expect(migrate(db)).toBe('002_shelter_nudge.sql');
    expect(migrate(db)).toBe('002_shelter_nudge.sql');
  });
  it('enforce foreign keys and CHECKs', () => {
    const db = testDb();
    expect(() => db.prepare("INSERT INTO villages (id, gp_id, name, name_or, lat, lng) VALUES ('x', 'missing-gp', 'n', 'n', 1, 1)").run()).toThrow(/FOREIGN KEY/);
    expect(() => db.prepare(`UPDATE alerts SET status = 'live' WHERE id = ?`).run(E.SEED.alertDraft)).toThrow(/CHECK/);
    expect(() => db.prepare(`UPDATE alerts SET demo_simulated = 0 WHERE id = ?`).run(E.SEED.alertDraft)).toThrow(/CHECK/);
    expect(() => db.prepare(`UPDATE shelters SET occupancy = 999 WHERE id = ?`).run(E.SEED.shelterA)).toThrow(/CHECK/);
  });
});

describe('seed', () => {
  const db = testDb();
  const n = (t: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;

  it('creates the demo data', () => {
    expect(n('users')).toBe(5);
    expect(n('villages')).toBe(2);
    expect(n('shelters')).toBe(1);
    expect(n('alerts')).toBe(1);
    expect(n('guidance_items')).toBe(4);
    expect(n('citizens')).toBe(1);
    expect(n('alert_targets')).toBe(2);
  });
  it('uses the fixed SEED ids and a draft alert', () => {
    const a = db.prepare('SELECT status, demo_simulated FROM alerts WHERE id = ?').get(E.SEED.alertDraft);
    expect(a).toEqual({ status: 'draft', demo_simulated: 1 });
    const s = db.prepare('SELECT manager_user_id FROM shelters WHERE id = ?').get(E.SEED.shelterA);
    expect(s).toEqual({ manager_user_id: E.SEED.users.shelter });
  });
  it('gives every demo account the demo password and the right area', () => {
    const rows = db.prepare('SELECT identifier, role, jurisdiction_type, password_hash FROM users ORDER BY identifier').all() as {
      identifier: string; role: string; jurisdiction_type: string; password_hash: string;
    }[];
    expect(rows.map((r) => r.identifier).sort()).toEqual(E.DEMO_STAFF_ACCOUNTS.map((a) => a.identifier).sort());
    for (const r of rows) expect(bcrypt.compareSync(DEMO_PASSWORD, r.password_hash)).toBe(true);
    expect(Object.fromEntries(rows.map((r) => [r.role, r.jurisdiction_type]))).toEqual({
      collector: 'district', deoc_officer: 'district', block_officer: 'block', volunteer: 'village', shelter_manager: 'village',
    });
  });
});

describe('jurisdiction', () => {
  const db = testDb();
  const district = { type: 'district' as const, id: E.SEED.district };
  const block = { type: 'block' as const, id: E.SEED.block };
  const villageA = { type: 'village' as const, id: E.SEED.villageA };

  it('district contains its villages and blocks', () => {
    expect(isWithin(db, district, villageA)).toBe(true);
    expect(isWithin(db, district, block)).toBe(true);
  });
  it('block officer cannot reach the district or another block', () => {
    expect(isWithin(db, block, district)).toBe(false);
    expect(isWithin(db, block, { type: 'block', id: 'blk-other' })).toBe(false);
    expect(isWithin(db, block, villageA)).toBe(true);
  });
  it('village user sees only their village', () => {
    expect(isWithin(db, villageA, villageA)).toBe(true);
    expect(isWithin(db, villageA, { type: 'village', id: E.SEED.villageB })).toBe(false);
  });
  it('unknown areas are never within', () => {
    expect(isWithin(db, district, { type: 'village', id: 'nope' })).toBe(false);
  });
  it('lists villages in an area', () => {
    expect(villageIdsIn(db, district).sort()).toEqual([E.SEED.villageA, E.SEED.villageB].sort());
    expect(villageIdsIn(db, villageA)).toEqual([E.SEED.villageA]);
  });
});

describe('mappers', () => {
  const db = testDb();
  it('masks and normalises phones', () => {
    expect(maskPhone('+919000000001')).toBe('+91 90•••••001');
    expect(normalizePhone('9000000001')).toBe('+919000000001');
    expect(normalizePhone('+91 90000 00001')).toBe('+919000000001');
  });
  it('maps the seeded citizen and shelter to contract shapes', () => {
    const c = mapCitizen(db.prepare('SELECT * FROM citizens WHERE id = ?').get(E.SEED.citizen) as CitizenRow);
    expect(E.CitizenDTO.parse(c).phoneMasked).toBe('+91 90•••••001');
    const s = mapShelter(db.prepare('SELECT * FROM shelters WHERE id = ?').get(E.SEED.shelterA) as ShelterRow);
    expect(E.ShelterDTO.parse(s).status).toBe('ready');
  });
});

describe('audit and rate limit', () => {
  it('writes an audit row with the actor kind', () => {
    const db = testDb();
    writeAudit(db, { kind: 'guest', deviceId: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f', villageId: E.SEED.villageA }, 'sos.create', 'sos', 'sos-x');
    expect(db.prepare("SELECT actor_kind, actor_device_id FROM audit_log WHERE entity_id = 'sos-x'").get()).toEqual({
      actor_kind: 'guest', actor_device_id: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
    });
  });
  it('rate limiter allows N per window then throws RATE_LIMIT', () => {
    const rl = createRateLimiter({ limit: 3, windowMs: 600_000 });
    rl.hit('p', 0); rl.hit('p', 1); rl.hit('p', 2);
    expect(() => rl.hit('p', 3)).toThrow(E.RateLimitError);
    expect(() => rl.hit('other', 3)).not.toThrow();
    expect(() => rl.hit('p', 600_001)).not.toThrow();
  });
});
