import bcrypt from 'bcryptjs';
import { DEMO_STAFF_ACCOUNTS, DEMO_CITIZEN_PHONES, SEED, type JurisdictionType, type Role } from '@resqgrid/contracts';
import { fixtures } from '@resqgrid/contracts/fixtures';
import type { DB } from './connection';
import { normalizePhone } from './mappers';

/** Demo staff password. Documented in the README; only valid in the seeded demo database. */
export const DEMO_PASSWORD = 'demo123';

/*
 * PROVISIONAL: Puri village names, Odia spellings and coordinates must be verified by QA on a map
 * before the demo (docs/DECISIONS.md, D7). Change them here and in packages/contracts/fixtures.
 */
const GEO = {
  district: { id: SEED.district, name: 'Puri', nameOr: 'ପୁରୀ' },
  block: { id: SEED.block, name: 'Brahmagiri', nameOr: 'ବ୍ରହ୍ମଗିରି' },
  gp: { id: SEED.gp, name: 'Arakhakuda GP', nameOr: 'ଆରଖକୁଦ ଗ୍ରାମ ପଞ୍ଚାୟତ' },
  villages: [
    { id: SEED.villageA, name: 'Arakhakuda', nameOr: 'ଆରଖକୁଦ', lat: 19.733, lng: 85.611 },
    { id: SEED.villageB, name: 'Puri village B (TBC)', nameOr: 'ଗ୍ରାମ B', lat: 19.76, lng: 85.65 },
  ],
};

const STAFF_IDS: Record<Role, string> = {
  collector: SEED.users.collector,
  deoc_officer: SEED.users.deoc,
  block_officer: SEED.users.block,
  volunteer: SEED.users.volunteer,
  shelter_manager: SEED.users.shelter,
};

const STAFF_AREA: Record<Role, { type: JurisdictionType; id: string }> = {
  collector: { type: 'district', id: SEED.district },
  deoc_officer: { type: 'district', id: SEED.district },
  block_officer: { type: 'block', id: SEED.block },
  volunteer: { type: 'village', id: SEED.villageA },
  shelter_manager: { type: 'village', id: SEED.villageA },
};

export interface SeedSummary {
  users: number;
  villages: number;
  shelters: number;
  alerts: number;
  guidance: number;
  citizens: number;
}

/** Inserts the demo data into an already-migrated, empty database, in one transaction. */
export function seedDemo(db: DB, opts: { bcryptCost: number; now?: number }): SeedSummary {
  const now = opts.now ?? Date.now();
  const hash = bcrypt.hashSync(DEMO_PASSWORD, opts.bcryptCost);
  const draft = fixtures.createAlert;

  db.transaction(() => {
    // geography
    db.prepare('INSERT INTO districts (id, name, name_or) VALUES (?, ?, ?)').run(GEO.district.id, GEO.district.name, GEO.district.nameOr);
    db.prepare('INSERT INTO blocks (id, district_id, name, name_or) VALUES (?, ?, ?, ?)').run(GEO.block.id, GEO.district.id, GEO.block.name, GEO.block.nameOr);
    db.prepare('INSERT INTO gram_panchayats (id, block_id, name, name_or) VALUES (?, ?, ?, ?)').run(GEO.gp.id, GEO.block.id, GEO.gp.name, GEO.gp.nameOr);
    const insVillage = db.prepare('INSERT INTO villages (id, gp_id, name, name_or, lat, lng) VALUES (?, ?, ?, ?, ?, ?)');
    for (const v of GEO.villages) insVillage.run(v.id, GEO.gp.id, v.name, v.nameOr, v.lat, v.lng);

    // staff
    const insUser = db.prepare(`
      INSERT INTO users (id, identifier, name, password_hash, role, jurisdiction_type, jurisdiction_id, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const a of DEMO_STAFF_ACCOUNTS) {
      const area = STAFF_AREA[a.role];
      insUser.run(STAFF_IDS[a.role], a.identifier, a.name, hash, a.role, area.type, area.id, now);
    }

    // returning demo citizen (9000000001); 9000000002 is left free for a live sign-up
    db.prepare(`
      INSERT INTO citizens (id, phone, name, village_id, lang, profile_json, created_via, created_at, last_login_at)
      VALUES (?, ?, ?, ?, 'or', ?, 'otp', ?, NULL)`).run(
      SEED.citizen,
      normalizePhone(DEMO_CITIZEN_PHONES.returning),
      'Demo Citizen',
      SEED.villageA,
      JSON.stringify({ elderly: true, disability: false, pregnant: false, children: false, fisherfolk: true, farmer: false }),
      now - 24 * 3_600_000,
    );

    // shelter, empty and verified 30 minutes ago
    db.prepare(`
      INSERT INTO shelters (id, village_id, manager_user_id, name, name_or, lat, lng, capacity, occupancy,
                            facilities_json, supplies_json, readiness_json, last_verified_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 400, 0, ?, ?, ?, ?)`).run(
      SEED.shelterA,
      SEED.villageA,
      SEED.users.shelter,
      'Arakhakuda Multipurpose Cyclone Shelter',
      'ଆରଖକୁଦ ବହୁମୁଖୀ ବାତ୍ୟା ଆଶ୍ରୟସ୍ଥଳୀ',
      19.735,
      85.613,
      JSON.stringify({ water: true, toilet: true, medical: true, power: true }),
      JSON.stringify({ food: 'ok', water: 'ok', med: 'ok', power: 'ok', toilets: 'ok' }),
      JSON.stringify({ doors: true, generator: true, firstAid: true }),
      now - 30 * 60_000,
    );

    // draft alert: DEOC drafts, Collector approves, DEOC publishes during the demo
    db.prepare(`
      INSERT INTO alerts (id, source, severity, title, title_or, original_text, issued_at, expires_at,
                          status, demo_simulated, created_by, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'draft', 1, ?, ?)`).run(
      SEED.alertDraft, draft.source, draft.severity, draft.title, draft.titleOr, draft.originalText,
      now, now + 24 * 3_600_000, SEED.users.deoc, now,
    );
    const insTarget = db.prepare('INSERT INTO alert_targets (alert_id, village_id) VALUES (?, ?)');
    for (const v of GEO.villages) insTarget.run(SEED.alertDraft, v.id);

    const insGuidance = db.prepare(`
      INSERT INTO guidance_items (id, alert_id, phase, profile_key, lang, title, body, audio_url, ai_drafted, reviewed_by, reviewed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 0, ?, ?)`);
    for (const g of draft.guidance) {
      insGuidance.run(g.id, SEED.alertDraft, g.phase, g.profileKey, g.lang, g.title, g.body, SEED.users.collector, now);
    }
  })();

  const count = (table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
  return {
    users: count('users'),
    villages: count('villages'),
    shelters: count('shelters'),
    alerts: count('alerts'),
    guidance: count('guidance_items'),
    citizens: count('citizens'),
  };
}
