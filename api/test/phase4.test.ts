import { describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { EnvelopeErr, SEED, routes, type RouteKey } from '@resqgrid/contracts';
import { createApp } from '../src/app';
import type { DB } from '../src/db/connection';
import { istDateTime, istTime } from '../src/services/time';
import { ACK_BUCKET_MS } from '../src/modules/reports/timeline.service';
import { DEVICE_A, DEVICE_B, testConfig, testDb } from './helpers';

const BASE = '/api/v1';
const FAST = { BCRYPT_COST: '4', PUBLIC_AUTH_IP_LIMIT: '100000' };
const uuid = () => crypto.randomUUID();
const MIN = 60_000;
const DEVICE_C = '8c9d0e1f-2a3b-4c4d-9e5f-6a7b8c9d0e1f';

function addOtherArea(db: DB) {
  const now = Date.now();
  db.prepare("INSERT INTO blocks (id, district_id, name, name_or) VALUES ('blk-other', ?, 'Other block', 'ଅନ୍ୟ ବ୍ଲକ')").run(SEED.district);
  db.prepare("INSERT INTO gram_panchayats (id, block_id, name, name_or) VALUES ('gp-other', 'blk-other', 'Other GP', 'ଅନ୍ୟ GP')").run();
  db.prepare("INSERT INTO villages (id, gp_id, name, name_or, lat, lng, population) VALUES ('vil-other', 'gp-other', 'Other village', 'ଅନ୍ୟ ଗ୍ରାମ', 19.9, 85.9, 500)").run();
  const hash = (db.prepare("SELECT password_hash FROM users WHERE identifier = 'deoc@demo'").get() as { password_hash: string }).password_hash;
  db.prepare(`INSERT INTO users (id, identifier, name, password_hash, role, jurisdiction_type, jurisdiction_id, created_at)
              VALUES ('usr-block-other', 'blockother@demo', 'Block Officer Other', ?, 'block_officer', 'block', 'blk-other', ?)`).run(hash, now);
}

function data<K extends RouteKey>(key: K, res: request.Response) {
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return routes[key].res.parse(res.body.data) as never;
}
const errOf = (res: request.Response) => EnvelopeErr.parse(res.body).error;
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const device = (t: string, d = DEVICE_A) => ({ Authorization: `Bearer ${t}`, 'X-Device-Id': d });

async function staff(app: Express, identifier: string): Promise<string> {
  const res = await request(app).post(`${BASE}/auth/demo-switch`).send({ identifier });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.data.token as string;
}
async function citizen(app: Express, phone = '9000000001', deviceId = DEVICE_A): Promise<string> {
  const otp = await request(app).post(`${BASE}/auth/citizen/otp`).send({ phone, lang: 'en' });
  const v = await request(app).post(`${BASE}/auth/citizen/verify`)
    .send({ otpRequestId: otp.body.data.otpRequestId, phone, otp: otp.body.data.demoOtp, deviceId });
  expect(v.status, JSON.stringify(v.body)).toBe(200);
  return v.body.data.token as string;
}
async function guest(app: Express, deviceId: string, villageId: string = SEED.villageA): Promise<string> {
  const res = await request(app).post(`${BASE}/auth/guest`).send({ deviceId, villageId, lang: 'or' });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.data.token as string;
}

type Entry = { id: string; at: number; kind: string; title: string; actorName: string };
type Report = { jurisdiction: string; verified: string[]; unverified: string[]; pending: string[]; officers: { name: string; role: string; actions: number }[] };

/**
 * The full demo flow: publish → 2 citizen acks in one 15-min bucket (+1 later) → volunteer confirms
 * → citizen SOS → verify → assign → volunteer accepted / on the way / reached / resolved → shelter update.
 * Publish and acks are moved back in time so the 15-minute grouping is deterministic.
 */
async function demoFlow() {
  const db = testDb();
  addOtherArea(db);
  const app = createApp({ db, cfg: testConfig(FAST) });
  const collector = await staff(app, 'collector@demo');
  const deoc = await staff(app, 'deoc@demo');
  const vol = await staff(app, 'volunteer@demo');
  const manager = await staff(app, 'shelter@demo');

  await request(app).post(`${BASE}/alerts/${SEED.alertDraft}/approve`).set(auth(collector)).expect(200);
  await request(app).post(`${BASE}/alerts/${SEED.alertDraft}/publish`).set(auth(deoc)).expect(200);

  for (const d of [DEVICE_A, DEVICE_B, DEVICE_C]) {
    const g = await guest(app, d);
    await request(app).post(`${BASE}/ack`).set(device(g, d))
      .send({ clientId: uuid(), alertId: SEED.alertDraft, villageId: SEED.villageA, source: 'citizen' }).expect(200);
  }
  // Deterministic times: publish at t0 - 1 min, two acks in one bucket, the third 20 min later.
  const t0 = Math.floor((Date.now() - 90 * MIN) / ACK_BUCKET_MS) * ACK_BUCKET_MS + MIN;
  db.prepare("UPDATE audit_log SET created_at = ? WHERE action = 'alert.publish'").run(t0 - MIN);
  db.prepare('UPDATE alerts SET published_at = ? WHERE id = ?').run(t0 - MIN, SEED.alertDraft);
  const ackIds = (db.prepare("SELECT id FROM acknowledgements WHERE source = 'citizen' ORDER BY created_at, id").all() as { id: string }[]).map((r) => r.id);
  db.prepare('UPDATE acknowledgements SET created_at = ? WHERE id = ?').run(t0, ackIds[0]);
  db.prepare('UPDATE acknowledgements SET created_at = ? WHERE id = ?').run(t0 + 2 * MIN, ackIds[1]);
  db.prepare('UPDATE acknowledgements SET created_at = ? WHERE id = ?').run(t0 + 20 * MIN, ackIds[2]);

  await request(app).post(`${BASE}/ack`).set(auth(vol))
    .send({ clientId: uuid(), alertId: SEED.alertDraft, villageId: SEED.villageA, source: 'volunteer' }).expect(200);

  const cit = await citizen(app);
  const sos = (await request(app).post(`${BASE}/sos`).set(device(cit)).send({
    clientId: uuid(), villageId: SEED.villageA, type: 'medical', peopleCount: 2,
    vulnerability: { elderly: true, disability: false, pregnant: false, children: false },
  })).body.data as { id: string };
  await request(app).post(`${BASE}/sos/${sos.id}/verify`).set(auth(deoc)).expect(200);
  const task = (await request(app).post(`${BASE}/sos/${sos.id}/assign`).set(auth(deoc)).send({ volunteerUserId: SEED.users.volunteer })).body.data as { id: string };
  for (const to of ['accepted', 'on_the_way', 'reached']) {
    await request(app).post(`${BASE}/tasks/${task.id}/transition`).set(auth(vol)).send({ to }).expect(200);
  }
  await request(app).post(`${BASE}/tasks/${task.id}/transition`).set(auth(vol)).send({ to: 'resolved', note: 'Taken to the shelter' }).expect(200);

  await request(app).post(`${BASE}/shelters/${SEED.shelterA}/update`).set(auth(manager)).send({
    clientId: uuid(), shelterId: SEED.shelterA, occupancy: 180,
    supplies: { food: 'ok', water: 'low', med: 'ok', power: 'ok', toilets: 'ok' },
    readiness: { doors: true, generator: true, firstAid: true },
    newNeed: { item: 'drinking water packets', quantity: 200 },
  }).expect(200);

  return { db, app, deoc, collector, vol, t0, sosId: sos.id };
}

describe('villageTimeline', () => {
  it('tells the whole village story in order, with citizen acks grouped per 15 minutes', async () => {
    const { app, deoc } = await demoFlow();
    const res = data('villageTimeline', await request(app).get(`${BASE}/timeline/village/${SEED.villageA}`).set(auth(deoc))) as
      { villageName: string; entries: Entry[] };
    expect(res.villageName).toBe('Arakhakuda');
    const kinds = res.entries.map((e) => e.kind);
    expect(kinds).toEqual([
      'alert.published', 'ack', 'ack', 'ack',
      'sos.received', 'sos.verified', 'sos.assigned',
      'task.update', 'task.update', 'task.update', 'sos.resolved', 'shelter.update',
    ]);
    const titles = res.entries.map((e) => e.title);
    expect(titles[0]).toMatch(/^Warning published: Cyclone Daya/);
    expect(titles[1]).toBe('2 citizens acknowledged');
    expect(titles[2]).toBe('1 citizen acknowledged');
    expect(titles[3]).toBe('Village confirmed by Volunteer (demo)');
    expect(titles[4]).toBe('Medical SOS, 2 people received');
    expect(titles[6]).toBe('Medical SOS assigned to Volunteer (demo)');
    expect(titles.slice(7, 10).map((t) => t.split(':')[0])).toEqual(['Volunteer accepted', 'Volunteer on the way', 'Volunteer reached']);
    expect(titles[11]).toBe('Arakhakuda Multipurpose Cyclone Shelter: 180 of 400, water low, needs 200 drinking water packets');
    expect(res.entries[0]!.actorName).toBe('DEOC Officer (demo)');
    expect(res.entries[4]!.actorName).toMatch(/^Citizen \+91 90•••••001$/);
    // oldest first, ids unique
    const at = res.entries.map((e) => e.at);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(new Set(res.entries.map((e) => e.id)).size).toBe(res.entries.length);
  });

  it('filters by the from/to window', async () => {
    const { app, deoc } = await demoFlow();
    const from = Date.now() - 5 * MIN;
    const res = data('villageTimeline', await request(app).get(`${BASE}/timeline/village/${SEED.villageA}?from=${from}&to=${Date.now() + MIN}`).set(auth(deoc))) as { entries: Entry[] };
    // the backdated publish and citizen acks are outside; everything from the volunteer confirmation on is inside
    expect(res.entries.map((e) => e.kind)).not.toContain('alert.published');
    expect(res.entries[0]!.title).toBe('Village confirmed by Volunteer (demo)');
    expect(res.entries.every((e) => e.at >= from)).toBe(true);
    const empty = data('villageTimeline', await request(app).get(`${BASE}/timeline/village/${SEED.villageB}`).set(auth(deoc))) as { entries: Entry[] };
    expect(empty.entries.map((e) => e.kind)).toEqual(['alert.published']);
  });

  it('a village outside the area → 404; from after to → 400', async () => {
    const { app, deoc } = await demoFlow();
    const other = await staff(app, 'blockother@demo');
    const res = await request(app).get(`${BASE}/timeline/village/${SEED.villageA}`).set(auth(other));
    expect(res.status).toBe(404);
    expect(errOf(res).code).toBe('NOT_FOUND');
    expect((await request(app).get(`${BASE}/timeline/village/nope`).set(auth(deoc))).status).toBe(404);
    const bad = await request(app).get(`${BASE}/timeline/village/${SEED.villageA}?from=${Date.now()}&to=${Date.now() - MIN}`).set(auth(deoc));
    expect(bad.status).toBe(400);
    const vol = await staff(app, 'volunteer@demo');
    expect((await request(app).get(`${BASE}/timeline/village/${SEED.villageA}`).set(auth(vol))).status).toBe(403);
  });
});

describe('sitrep', () => {
  const window = (t0: number) => ({ from: t0 - 10 * MIN, to: Date.now() + MIN });

  it('groups verified facts, unverified reports, pending work and officers', async () => {
    const { app, deoc, t0 } = await demoFlow();
    // a second SOS from a guest device, not yet verified
    const g = await guest(app, '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d');
    await request(app).post(`${BASE}/sos`).set(device(g, '1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d')).send({
      clientId: uuid(), villageId: SEED.villageA, type: 'trapped', peopleCount: 3,
      vulnerability: { elderly: false, disability: false, pregnant: false, children: true },
    }).expect(200);

    const r = data('sitrep', await request(app).post(`${BASE}/sitrep`).set(auth(deoc))
      .send({ jurisdictionId: SEED.district, jurisdictionType: 'district', ...window(t0) })) as Report;
    expect(r.jurisdiction).toBe('Puri district');

    const v = r.verified.join('\n');
    expect(v).toContain(`Warning published at ${istTime(t0 - MIN)}: Cyclone Daya`);
    expect(v).toContain('to 2 villages (Arakhakuda, Puri village B (TBC))');
    expect(v).toContain('Cyclone Daya: 1 of 2 villages acknowledged (Arakhakuda confirmed by volunteer)');
    expect(v).toMatch(/1 SOS resolved in Arakhakuda \(1\), 1 assigned to volunteers, 1 verified; median time to assign \d+ min\./);
    expect(v).toMatch(/Arakhakuda Multipurpose Cyclone Shelter: 180 of 400 people, verified at \d\d:\d\d; water low\./);

    const u = r.unverified.join('\n');
    expect(u).toMatch(/1 SOS awaiting verification: Trapped, Arakhakuda, \d+ min waiting\./);
    expect(u).toContain('1 SOS from a guest device without a verified number (Arakhakuda (1))');

    const p = r.pending.join('\n');
    expect(p).toContain('Cyclone Daya: no acknowledgement yet from Puri village B (TBC).');
    expect(p).toContain('Arakhakuda Multipurpose Cyclone Shelter needs 200 drinking water packets.');

    // officers: most active first; DEOC published + verified + assigned
    expect(r.officers[0]!.name).toBe('Volunteer (demo)');
    expect(r.officers.find((o) => o.name === 'DEOC Officer (demo)')).toEqual({ name: 'DEOC Officer (demo)', role: 'deoc_officer', actions: 3 });
    expect(r.officers.find((o) => o.name === 'Collector (demo)')?.actions).toBe(1);
    const counts = r.officers.map((o) => o.actions);
    expect([...counts].sort((a, b) => b - a)).toEqual(counts);
  });

  it('lists escalations and stale shelters as pending', async () => {
    const { app, db, deoc, t0 } = await demoFlow();
    // another number: the demo citizen's OTP resend window (30 s) is still running
    const cit = await citizen(app, '9000000003', DEVICE_B);
    const sos = (await request(app).post(`${BASE}/sos`).set(device(cit, DEVICE_B)).send({
      clientId: uuid(), villageId: SEED.villageA, type: 'evacuation', peopleCount: 5,
      vulnerability: { elderly: false, disability: false, pregnant: false, children: false },
    })).body.data as { id: string };
    await request(app).post(`${BASE}/sos/${sos.id}/verify`).set(auth(deoc)).expect(200);
    await request(app).post(`${BASE}/sos/${sos.id}/escalate`).set(auth(deoc)).send({ to: 'seoc', reason: 'Road blocked by trees' }).expect(200);
    db.prepare('UPDATE shelters SET last_verified_at = ? WHERE id = ?').run(Date.now() - 3 * 60 * MIN, SEED.shelterA);

    const r = data('sitrep', await request(app).post(`${BASE}/sitrep`).set(auth(deoc))
      .send({ jurisdictionId: SEED.district, jurisdictionType: 'district', ...window(t0) })) as Report;
    const p = r.pending.join('\n');
    expect(p).toContain('Evacuation SOS, 5 people, Arakhakuda: routed to SEOC (Road blocked by trees) — awaiting decision.');
    expect(p).toMatch(/Arakhakuda Multipurpose Cyclone Shelter: not verified since \d\d:\d\d \(3 h ago\)\./);
  });

  it('rejects windows over 7 days, other areas and mismatched types', async () => {
    const { app, deoc } = await demoFlow();
    const now = Date.now();
    const long = await request(app).post(`${BASE}/sitrep`).set(auth(deoc))
      .send({ jurisdictionId: SEED.district, jurisdictionType: 'district', from: now - 8 * 24 * 60 * MIN, to: now });
    expect(long.status).toBe(400);
    expect(errOf(long).code).toBe('VALIDATION');

    const other = await staff(app, 'blockother@demo');
    const out = await request(app).post(`${BASE}/sitrep`).set(auth(other))
      .send({ jurisdictionId: SEED.block, jurisdictionType: 'block', from: now - 60 * MIN, to: now });
    expect(out.status).toBe(403);

    const mismatch = await request(app).post(`${BASE}/sitrep`).set(auth(deoc))
      .send({ jurisdictionId: SEED.block, jurisdictionType: 'district', from: now - 60 * MIN, to: now });
    expect(mismatch.status).toBe(400);

    const block = data('sitrep', await request(app).post(`${BASE}/sitrep`).set(auth(deoc))
      .send({ jurisdictionId: SEED.block, jurisdictionType: 'block', from: now - 3 * 60 * MIN, to: now + MIN })) as Report;
    expect(block.jurisdiction).toBe('Brahmagiri block');
  });
});

describe('IST formatting', () => {
  it('does not depend on the process time zone', () => {
    const ms = Date.UTC(2026, 11, 12, 4, 30); // 10:00 IST
    for (const tz of ['UTC', 'America/New_York', 'Asia/Kolkata']) {
      process.env.TZ = tz;
      expect(istTime(ms)).toBe('10:00');
      expect(istDateTime(ms)).toBe('12 Dec, 10:00');
      expect(istTime(Date.UTC(2026, 11, 12, 18, 45))).toBe('00:15'); // crosses midnight in IST
    }
    process.env.TZ = 'UTC';
  });
});
