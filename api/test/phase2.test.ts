import { describe, expect, it, beforeEach } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { EnvelopeErr, SEED, routes, type RouteKey } from '@resqgrid/contracts';
import { createApp } from '../src/app';
import type { DB } from '../src/db/connection';
import { signCitizen } from '../src/services/tokens';
import { DEVICE_A, DEVICE_B, testConfig, testDb } from './helpers';

const BASE = '/api/v1';
const FAST = { BCRYPT_COST: '4', PUBLIC_AUTH_IP_LIMIT: '100000' };
const uuid = () => crypto.randomUUID();

function setup(overrides: Record<string, string> = {}) {
  const db = testDb();
  const cfg = testConfig({ ...FAST, ...overrides });
  return { db, cfg, app: createApp({ db, cfg }) };
}

/** Checks an ok response against the route's response schema (register also does this). */
function data<K extends RouteKey>(key: K, res: request.Response) {
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  expect(res.body.ok).toBe(true);
  // Parsed against the contract; tests then cast to the few fields they assert on.
  return routes[key].res.parse(res.body.data) as never;
}
const errOf = (res: request.Response) => EnvelopeErr.parse(res.body).error;

async function staffToken(app: Express, identifier: string): Promise<string> {
  const res = await request(app).post(`${BASE}/auth/demo-switch`).send({ identifier });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body.data.token as string;
}
const auth = (t: string) => ({ Authorization: `Bearer ${t}` });
const device = (t: string, d = DEVICE_A) => ({ Authorization: `Bearer ${t}`, 'X-Device-Id': d });

async function approveAndPublish(app: Express, alertId = SEED.alertDraft) {
  const collector = await staffToken(app, 'collector@demo');
  const deoc = await staffToken(app, 'deoc@demo');
  expect((await request(app).post(`${BASE}/alerts/${alertId}/approve`).set(auth(collector))).status).toBe(200);
  const pub = await request(app).post(`${BASE}/alerts/${alertId}/publish`).set(auth(deoc));
  expect(pub.status, JSON.stringify(pub.body)).toBe(200);
  return { collector, deoc };
}

async function citizenLogin(app: Express, phone = '9000000001', deviceId = DEVICE_A) {
  const otp = await request(app).post(`${BASE}/auth/citizen/otp`).send({ phone, lang: 'or' });
  expect(otp.status, JSON.stringify(otp.body)).toBe(200);
  const v = await request(app).post(`${BASE}/auth/citizen/verify`)
    .send({ otpRequestId: otp.body.data.otpRequestId, phone, otp: otp.body.data.demoOtp, deviceId });
  expect(v.status, JSON.stringify(v.body)).toBe(200);
  return v.body.data as { token: string; isNew: boolean; citizen: { id: string } };
}

// ── staff auth ────────────────────────────────────────────────────────────────
describe('staff login', () => {
  it('logs in with the right password and returns the area name', async () => {
    const { app } = setup();
    const res = await request(app).post(`${BASE}/auth/login`).send({ identifier: 'deoc@demo', password: 'demo123' });
    const d = data('login', res) as { user: { role: string; jurisdiction: { name: string } } };
    expect(d.user.role).toBe('deoc_officer');
    expect(d.user.jurisdiction.name).toBe('Puri');
  });
  it('gives the same message for a wrong password and an unknown account', async () => {
    const { app } = setup();
    const a = await request(app).post(`${BASE}/auth/login`).send({ identifier: 'deoc@demo', password: 'wrong-pass' });
    const b = await request(app).post(`${BASE}/auth/login`).send({ identifier: 'nobody@demo', password: 'wrong-pass' });
    expect(a.status).toBe(401);
    expect(errOf(a).message).toBe('Wrong account or password');
    expect(errOf(b).message).toBe(errOf(a).message);
  });
  it('rate-limits repeated attempts on one account', async () => {
    const { app } = setup({ LOGIN_LIMIT_PER_MIN: '3' });
    for (let i = 0; i < 3; i++) await request(app).post(`${BASE}/auth/login`).send({ identifier: 'deoc@demo', password: 'wrong-pass' });
    const res = await request(app).post(`${BASE}/auth/login`).send({ identifier: 'deoc@demo', password: 'demo123' });
    expect(res.status).toBe(429);
    expect(errOf(res).code).toBe('RATE_LIMIT');
    expect(errOf(res).retryAfterSec).toBeGreaterThan(0);
  });
  it('demo switch works only in demo mode', async () => {
    expect((await request(setup().app).post(`${BASE}/auth/demo-switch`).send({ identifier: 'volunteer@demo' })).status).toBe(200);
    const off = await request(setup({ DEMO_MODE: 'false' }).app).post(`${BASE}/auth/demo-switch`).send({ identifier: 'volunteer@demo' });
    expect(off.status).toBe(403);
    expect((await request(setup().app).post(`${BASE}/auth/demo-switch`).send({ identifier: 'ghost@demo' })).status).toBe(404);
  });
});

// ── citizen OTP ───────────────────────────────────────────────────────────────
describe('citizen OTP login', () => {
  it('returns demoOtp only in demo mode', async () => {
    const on = await request(setup().app).post(`${BASE}/auth/citizen/otp`).send({ phone: '9000000002', lang: 'or' });
    expect(on.body.data.demoOtp).toMatch(/^\d{6}$/);
    const off = await request(setup({ DEMO_MODE: 'false' }).app).post(`${BASE}/auth/citizen/otp`).send({ phone: '9000000002', lang: 'or' });
    expect(off.status).toBe(200);
    expect(off.body.data.demoOtp).toBeUndefined();
  });

  it('never stores the code itself', async () => {
    const { app, db } = setup();
    const res = await request(app).post(`${BASE}/auth/citizen/otp`).send({ phone: '9000000002', lang: 'en' });
    const row = db.prepare('SELECT otp_hash, phone FROM otp_requests').get() as { otp_hash: string; phone: string };
    expect(row.phone).toBe('+919000000002');
    expect(row.otp_hash).not.toContain(res.body.data.demoOtp);
    expect(row.otp_hash.startsWith('$2')).toBe(true);
  });

  it('counts down wrong tries, then locks the code', async () => {
    const { app } = setup();
    const otp = await request(app).post(`${BASE}/auth/citizen/otp`).send({ phone: '9000000002', lang: 'or' });
    const { otpRequestId, demoOtp } = otp.body.data as { otpRequestId: string; demoOtp: string };
    const wrong = demoOtp === '000000' ? '111111' : '000000';
    const messages: string[] = [];
    for (let i = 0; i < 5; i++) {
      const r = await request(app).post(`${BASE}/auth/citizen/verify`).send({ otpRequestId, phone: '9000000002', otp: wrong, deviceId: DEVICE_A });
      expect(r.status).toBe(400);
      expect(errOf(r).fields?.otp).toBeDefined();
      messages.push(errOf(r).message);
    }
    expect(messages[0]).toBe('Wrong code, 4 tries left');
    expect(messages[3]).toBe('Wrong code, 1 try left');
    expect(messages[4]).toBe('Too many wrong tries, request a new code');
    // Even the right code is refused now
    const right = await request(app).post(`${BASE}/auth/citizen/verify`).send({ otpRequestId, phone: '9000000002', otp: demoOtp, deviceId: DEVICE_A });
    expect(errOf(right).message).toBe('Too many wrong tries, request a new code');
  });

  it('refuses an expired code', async () => {
    const { app, db } = setup();
    const otp = await request(app).post(`${BASE}/auth/citizen/otp`).send({ phone: '9000000002', lang: 'or' });
    db.prepare('UPDATE otp_requests SET expires_at = ?').run(Date.now() - 1);
    const r = await request(app).post(`${BASE}/auth/citizen/verify`)
      .send({ otpRequestId: otp.body.data.otpRequestId, phone: '9000000002', otp: otp.body.data.demoOtp, deviceId: DEVICE_A });
    expect(errOf(r).message).toBe('Code expired, request a new one');
  });

  it('refuses a resend within 30 s', async () => {
    const { app } = setup();
    await request(app).post(`${BASE}/auth/citizen/otp`).send({ phone: '9000000002', lang: 'or' });
    const r = await request(app).post(`${BASE}/auth/citizen/otp`).send({ phone: '9000000002', lang: 'or' });
    expect(r.status).toBe(429);
    expect(errOf(r).retryAfterSec).toBeGreaterThan(0);
    expect(errOf(r).retryAfterSec).toBeLessThanOrEqual(30);
    expect(r.headers['retry-after']).toBeDefined();
  });

  it('allows 3 requests per 10 minutes, refuses the 4th', async () => {
    const { app } = setup({ OTP_RESEND_SEC: '0' });
    for (let i = 0; i < 3; i++) {
      expect((await request(app).post(`${BASE}/auth/citizen/otp`).send({ phone: '9000000002', lang: 'or' })).status).toBe(200);
    }
    const r = await request(app).post(`${BASE}/auth/citizen/otp`).send({ phone: '9000000002', lang: 'or' });
    expect(r.status).toBe(429);
    expect(errOf(r).code).toBe('RATE_LIMIT');
    expect(errOf(r).retryAfterSec).toBeGreaterThan(500);
  });

  it('rate-limits the public citizen routes per IP', async () => {
    const { app } = setup({ PUBLIC_AUTH_IP_LIMIT: '2' });
    await request(app).post(`${BASE}/auth/guest`).send({ deviceId: DEVICE_A, villageId: SEED.villageA, lang: 'or' });
    await request(app).post(`${BASE}/auth/guest`).send({ deviceId: DEVICE_A, villageId: SEED.villageA, lang: 'or' });
    expect((await request(app).post(`${BASE}/auth/guest`).send({ deviceId: DEVICE_A, villageId: SEED.villageA, lang: 'or' })).status).toBe(429);
  });

  it('a returning citizen is not new; a fresh number is', async () => {
    const { app } = setup();
    expect((await citizenLogin(app, '9000000001')).isNew).toBe(false);
    expect((await citizenLogin(app, '9000000002', DEVICE_B)).isNew).toBe(true);
  });

  it('a code works only once', async () => {
    const { app } = setup();
    const otp = await request(app).post(`${BASE}/auth/citizen/otp`).send({ phone: '9000000001', lang: 'or' });
    const body = { otpRequestId: otp.body.data.otpRequestId, phone: '9000000001', otp: otp.body.data.demoOtp, deviceId: DEVICE_A };
    expect((await request(app).post(`${BASE}/auth/citizen/verify`).send(body)).status).toBe(200);
    const again = await request(app).post(`${BASE}/auth/citizen/verify`).send(body);
    expect(errOf(again).message).toBe('This code was already used, request a new one');
  });

  it('the token only works from the phone it was issued to', async () => {
    const { app } = setup();
    const { token } = await citizenLogin(app);
    expect((await request(app).get(`${BASE}/citizen/me`).set(device(token, DEVICE_A))).status).toBe(200);
    const other = await request(app).get(`${BASE}/citizen/me`).set(device(token, DEVICE_B));
    expect(other.status).toBe(401);
  });

  it('updates and returns the profile with a masked phone', async () => {
    const { app } = setup();
    const { token } = await citizenLogin(app, '9000000002');
    const res = await request(app).put(`${BASE}/citizen/me`).set(device(token)).send({
      name: 'Test Resident', villageId: SEED.villageB, lang: 'en',
      profile: { elderly: false, disability: false, pregnant: true, children: true, fisherfolk: false, farmer: true },
    });
    const d = data('citizenUpdate', res) as { villageId: string; phoneMasked: string; profile: { farmer: boolean } };
    expect(d.villageId).toBe(SEED.villageB);
    expect(d.phoneMasked).toBe('+91 90•••••002');
    expect(d.profile.farmer).toBe(true);
    const bad = await request(app).put(`${BASE}/citizen/me`).set(device(token)).send({
      villageId: 'nowhere', lang: 'en', profile: { elderly: false, disability: false, pregnant: false, children: false, fisherfolk: false, farmer: false },
    });
    expect(bad.status).toBe(400);
  });
});

// ── geo ───────────────────────────────────────────────────────────────────────
describe('geo', () => {
  it('searches villages by English or Odia name', async () => {
    const { app } = setup();
    const en = data('listVillages', await request(app).get(`${BASE}/geo/villages?q=arakh`)) as unknown as { id: string }[];
    expect(en.map((v) => v.id)).toEqual([SEED.villageA]);
    const or = data('listVillages', await request(app).get(`${BASE}/geo/villages?q=${encodeURIComponent('ଆରଖ')}`)) as unknown as unknown[];
    expect(or).toHaveLength(1);
    expect((data('listVillages', await request(app).get(`${BASE}/geo/villages`)) as unknown as unknown[]).length).toBe(2);
  });
  it('the tree is limited to the user area', async () => {
    const { app } = setup();
    const vol = await staffToken(app, 'volunteer@demo');
    const tree = data('geoTree', await request(app).get(`${BASE}/geo/tree`).set(auth(vol))) as unknown as
      { blocks: { gps: { villages: { id: string }[] }[] }[] }[];
    expect(tree[0]!.blocks[0]!.gps[0]!.villages.map((v) => v.id)).toEqual([SEED.villageA]);
  });
});

// ── alerts ────────────────────────────────────────────────────────────────────
describe('alert lifecycle', () => {
  let app: Express;
  let db: DB;
  beforeEach(() => ({ app, db } = setup()));

  const newAlert = () => ({
    source: 'IMD bulletin (SIMULATED DRILL)', severity: 'warning', title: 'Test alert', titleOr: 'ପରୀକ୍ଷା',
    originalText: 'SIMULATED', issuedAt: Date.now(), expiresAt: Date.now() + 3_600_000, targetVillageIds: [SEED.villageA],
    guidance: [{ phase: 'before', profileKey: 'general', lang: 'en', title: 'Go to shelter', body: 'Now.' }],
  });

  it('roles: block officer cannot create, DEOC cannot approve, publish needs approval', async () => {
    const block = await staffToken(app, 'block@demo');
    expect((await request(app).post(`${BASE}/alerts`).set(auth(block)).send(newAlert())).status).toBe(403);

    const deoc = await staffToken(app, 'deoc@demo');
    expect((await request(app).post(`${BASE}/alerts/${SEED.alertDraft}/approve`).set(auth(deoc))).status).toBe(403);

    const early = await request(app).post(`${BASE}/alerts/${SEED.alertDraft}/publish`).set(auth(deoc));
    expect(early.status).toBe(409);
    expect(errOf(early).message).toBe('The Collector must approve this alert first');
  });

  it('draft → approved → published → cancelled, with names and audit', async () => {
    const collector = await staffToken(app, 'collector@demo');
    const deoc = await staffToken(app, 'deoc@demo');
    const created = data('createAlert', await request(app).post(`${BASE}/alerts`).set(auth(deoc)).send(newAlert())) as
      { id: string; status: string; createdBy: string; demoSimulated: boolean; guidance: { reviewedBy: string; aiDrafted: boolean }[] };
    expect(created.status).toBe('draft');
    expect(created.createdBy).toBe('DEOC Officer (demo)');
    expect(created.demoSimulated).toBe(true);
    expect(created.guidance[0]).toMatchObject({ reviewedBy: 'DEOC Officer (demo)', aiDrafted: false });

    const approved = data('approveAlert', await request(app).post(`${BASE}/alerts/${created.id}/approve`).set(auth(collector))) as { status: string; approvedBy: string };
    expect(approved).toMatchObject({ status: 'approved', approvedBy: 'Collector (demo)' });

    const edit = await request(app).put(`${BASE}/alerts/${created.id}`).set(auth(deoc)).send(newAlert());
    expect(edit.status).toBe(409);
    expect(errOf(edit).message).toBe('Only drafts can be edited');

    const published = data('publishAlert', await request(app).post(`${BASE}/alerts/${created.id}/publish`).set(auth(deoc))) as { status: string; publishedAt: number };
    expect(published.status).toBe('published');
    expect(published.publishedAt).toBeGreaterThan(0);

    const cancelled = data('cancelAlert', await request(app).post(`${BASE}/alerts/${created.id}/cancel`).set(auth(collector)).send({ reason: 'Drill ended' })) as { status: string; cancelReason: string };
    expect(cancelled).toMatchObject({ status: 'cancelled', cancelReason: 'Drill ended' });

    const actions = (db.prepare("SELECT action FROM audit_log WHERE entity_type = 'alert' AND entity_id = ? ORDER BY created_at").all(created.id) as { action: string }[]).map((r) => r.action);
    expect(actions).toEqual(['alert.create', 'alert.approve', 'alert.publish', 'alert.cancel']);
  });

  it('publishing supersedes an older published alert for the same village', async () => {
    const { collector, deoc } = await approveAndPublish(app);
    const second = data('createAlert', await request(app).post(`${BASE}/alerts`).set(auth(deoc)).send(newAlert())) as { id: string };
    await request(app).post(`${BASE}/alerts/${second.id}/approve`).set(auth(collector));
    await request(app).post(`${BASE}/alerts/${second.id}/publish`).set(auth(deoc));
    const first = data('getAlert', await request(app).get(`${BASE}/alerts/${SEED.alertDraft}`).set(auth(deoc))) as { status: string };
    expect(first.status).toBe('superseded');
  });

  it('unreviewed AI-drafted guidance blocks approval until reviewed', async () => {
    const collector = await staffToken(app, 'collector@demo');
    db.prepare("UPDATE guidance_items SET ai_drafted = 1, reviewed_by = NULL, reviewed_at = NULL WHERE id = 'gdn-1'").run();
    const blocked = await request(app).post(`${BASE}/alerts/${SEED.alertDraft}/approve`).set(auth(collector));
    expect(blocked.status).toBe(409);
    expect(errOf(blocked).message).toBe('Review all AI-drafted guidance first');

    const reviewed = data('reviewGuidance', await request(app).put(`${BASE}/guidance/gdn-1`).set(auth(collector))
      .send({ phase: 'before', profileKey: 'general', lang: 'en', title: 'Prepare to leave', body: 'Pack documents and water.' })) as { aiDrafted: boolean; reviewedBy: string };
    expect(reviewed).toMatchObject({ aiDrafted: true, reviewedBy: 'Collector (demo)' });
    expect((await request(app).post(`${BASE}/alerts/${SEED.alertDraft}/approve`).set(auth(collector))).status).toBe(200);
  });

  it('guidance of a published alert cannot change', async () => {
    const { deoc } = await approveAndPublish(app);
    const r = await request(app).put(`${BASE}/guidance/gdn-1`).set(auth(deoc))
      .send({ phase: 'before', profileKey: 'general', lang: 'en', title: 'X', body: 'Y' });
    expect(r.status).toBe(409);
  });

  it('cannot target villages outside your area or unknown villages', async () => {
    const deoc = await staffToken(app, 'deoc@demo');
    const unknown = await request(app).post(`${BASE}/alerts`).set(auth(deoc)).send({ ...newAlert(), targetVillageIds: ['vil-nowhere'] });
    expect(unknown.status).toBe(400);
    db.prepare("INSERT INTO districts (id, name, name_or) VALUES ('dist-other', 'Other', 'ଅନ୍ୟ')").run();
    db.prepare("INSERT INTO blocks (id, district_id, name, name_or) VALUES ('blk-other', 'dist-other', 'O', 'O')").run();
    db.prepare("INSERT INTO gram_panchayats (id, block_id, name, name_or) VALUES ('gp-other', 'blk-other', 'O', 'O')").run();
    db.prepare("INSERT INTO villages (id, gp_id, name, name_or, lat, lng) VALUES ('vil-other', 'gp-other', 'O', 'O', 20, 86)").run();
    const outside = await request(app).post(`${BASE}/alerts`).set(auth(deoc)).send({ ...newAlert(), targetVillageIds: ['vil-other'] });
    expect(outside.status).toBe(403);
  });

  it('AI drafting is off', async () => {
    const deoc = await staffToken(app, 'deoc@demo');
    const r = await request(app).post(`${BASE}/alerts/${SEED.alertDraft}/guidance/draft`).set(auth(deoc));
    expect(r.status).toBe(409);
    expect(errOf(r).message).toBe('AI drafting is not enabled — pre-written guidance is used');
  });
});

describe('active alert for a phone', () => {
  it('is null before publish and the alert with guidance after', async () => {
    const { app } = setup();
    const { token } = await citizenLogin(app);
    const before = await request(app).get(`${BASE}/alerts/active?villageId=${SEED.villageA}`).set(device(token));
    expect(before.status).toBe(200);
    expect(before.body.data).toBeNull();
    await approveAndPublish(app);
    const after = data('activeAlert', await request(app).get(`${BASE}/alerts/active?villageId=${SEED.villageA}`).set(device(token))) as
      { id: string; guidance: unknown[] };
    expect(after.id).toBe(SEED.alertDraft);
    expect(after.guidance).toHaveLength(4);
  });

  it('a guest sees only their own village', async () => {
    const { app } = setup();
    await approveAndPublish(app);
    const g = await request(app).post(`${BASE}/auth/guest`).send({ deviceId: DEVICE_B, villageId: SEED.villageA, lang: 'or' });
    const token = g.body.data.token as string;
    expect((await request(app).get(`${BASE}/alerts/active?villageId=${SEED.villageA}`).set(device(token, DEVICE_B))).status).toBe(200);
    expect((await request(app).get(`${BASE}/alerts/active?villageId=${SEED.villageB}`).set(device(token, DEVICE_B))).status).toBe(403);
  });

  it('needs a login', async () => {
    const { app } = setup();
    expect((await request(app).get(`${BASE}/alerts/active?villageId=${SEED.villageA}`)).status).toBe(401);
  });
});

// ── acknowledgements and dashboard ────────────────────────────────────────────
describe('acknowledgements, coverage and dashboard', () => {
  it('refuses an ack on an unpublished alert', async () => {
    const { app } = setup();
    const { token } = await citizenLogin(app);
    const r = await request(app).post(`${BASE}/ack`).set(device(token))
      .send({ clientId: uuid(), alertId: SEED.alertDraft, villageId: SEED.villageA, source: 'citizen' });
    expect(r.status).toBe(409);
  });

  it('citizen ack, offline retry and a second tap all count once', async () => {
    const { app, db } = setup();
    await approveAndPublish(app);
    const { token } = await citizenLogin(app);
    const clientId = uuid();
    const body = { clientId, alertId: SEED.alertDraft, villageId: SEED.villageA, source: 'citizen' };
    const first = data('createAck', await request(app).post(`${BASE}/ack`).set(device(token)).send(body)) as { duplicate: boolean; id: string };
    expect(first.duplicate).toBe(false);
    const retry = data('createAck', await request(app).post(`${BASE}/ack`).set(device(token)).send(body)) as { duplicate: boolean; id: string };
    expect(retry).toMatchObject({ duplicate: true, id: first.id });
    const secondTap = data('createAck', await request(app).post(`${BASE}/ack`).set(device(token)).send({ ...body, clientId: uuid() })) as { duplicate: boolean; id: string };
    expect(secondTap).toMatchObject({ duplicate: true, id: first.id });
    expect((db.prepare('SELECT COUNT(*) AS n FROM acknowledgements').get() as { n: number }).n).toBe(1);
    const row = db.prepare('SELECT citizen_id, device_id FROM acknowledgements').get() as { citizen_id: string; device_id: string };
    expect(row).toEqual({ citizen_id: SEED.citizen, device_id: DEVICE_A });
  });

  it('a volunteer can only confirm their own village; staff cannot send citizen acks', async () => {
    const { app } = setup();
    await approveAndPublish(app);
    const vol = await staffToken(app, 'volunteer@demo');
    const outside = await request(app).post(`${BASE}/ack`).set(auth(vol))
      .send({ clientId: uuid(), alertId: SEED.alertDraft, villageId: SEED.villageB, source: 'volunteer' });
    expect(outside.status).toBe(403);
    const asCitizen = await request(app).post(`${BASE}/ack`).set(auth(vol))
      .send({ clientId: uuid(), alertId: SEED.alertDraft, villageId: SEED.villageA, source: 'citizen' });
    expect(asCitizen.status).toBe(403);
  });

  it('coverage: pending → citizens_only → acknowledged; dashboard KPIs follow', async () => {
    const { app } = setup();
    const { deoc } = await approveAndPublish(app);
    const coverage = async () =>
      data('ackCoverage', await request(app).get(`${BASE}/ack/coverage?alertId=${SEED.alertDraft}&jurisdictionId=${SEED.district}`).set(auth(deoc))) as unknown as
        { villageId: string; status: string; citizenCount: number }[];
    const dash = async () =>
      data('dashboard', await request(app).get(`${BASE}/dashboard?jurisdictionId=${SEED.district}`).set(auth(deoc))) as unknown as
        { kpis: { ackNum: number; ackDen: number; ackPct: number; sheltersTotal: number }; activeAlert: { id: string } | null; unacknowledged: unknown[]; map: { villages: { id: string; ack: string }[] } };

    expect((await coverage()).map((c) => c.status)).toEqual(['pending', 'pending']);
    const before = await dash();
    expect(before.kpis).toMatchObject({ ackNum: 0, ackDen: 2, ackPct: 0, sheltersTotal: 1 });
    expect(before.activeAlert?.id).toBe(SEED.alertDraft);
    expect(before.unacknowledged).toHaveLength(2);

    const { token } = await citizenLogin(app);
    await request(app).post(`${BASE}/ack`).set(device(token)).send({ clientId: uuid(), alertId: SEED.alertDraft, villageId: SEED.villageA, source: 'citizen' });
    const a = (await coverage()).find((c) => c.villageId === SEED.villageA)!;
    expect(a).toMatchObject({ status: 'citizens_only', citizenCount: 1 });
    const mid = await dash();
    expect(mid.kpis).toMatchObject({ ackNum: 1, ackDen: 2, ackPct: 0.5 });
    expect(mid.map.villages.find((v) => v.id === SEED.villageA)!.ack).toBe('citizens_only');

    const vol = await staffToken(app, 'volunteer@demo');
    await request(app).post(`${BASE}/ack`).set(auth(vol)).send({ clientId: uuid(), alertId: SEED.alertDraft, villageId: SEED.villageA, source: 'volunteer' });
    expect((await coverage()).find((c) => c.villageId === SEED.villageA)!.status).toBe('acknowledged');
  });

  it('dashboard: area check and 304 for an unchanged poll', async () => {
    const { app, db } = setup();
    const block = await staffToken(app, 'block@demo');
    expect((await request(app).get(`${BASE}/dashboard?jurisdictionId=${SEED.district}`).set(auth(block))).status).toBe(403);
    expect((await request(app).get(`${BASE}/dashboard?jurisdictionId=${SEED.block}`).set(auth(block))).status).toBe(200);
    const vol = await staffToken(app, 'volunteer@demo');
    expect((await request(app).get(`${BASE}/dashboard?jurisdictionId=${SEED.villageA}`).set(auth(vol))).status).toBe(403);

    const deoc = await staffToken(app, 'deoc@demo');
    const first = await request(app).get(`${BASE}/dashboard?jurisdictionId=${SEED.district}`).set(auth(deoc));
    const etag = first.headers.etag as string;
    expect(etag).toBeTruthy();
    const second = await request(app).get(`${BASE}/dashboard?jurisdictionId=${SEED.district}`).set(auth(deoc)).set('If-None-Match', etag);
    expect(second.status).toBe(304);
    // A change produces a new body and a 200
    db.prepare('UPDATE shelters SET occupancy = 10').run();
    const third = await request(app).get(`${BASE}/dashboard?jurisdictionId=${SEED.district}`).set(auth(deoc)).set('If-None-Match', etag);
    expect(third.status).toBe(200);
  });

  it('activity names actors, with citizens masked', async () => {
    const { app } = setup();
    const { deoc } = await approveAndPublish(app);
    const { token } = await citizenLogin(app);
    await request(app).post(`${BASE}/ack`).set(device(token)).send({ clientId: uuid(), alertId: SEED.alertDraft, villageId: SEED.villageA, source: 'citizen' });
    const d = data('dashboard', await request(app).get(`${BASE}/dashboard?jurisdictionId=${SEED.district}`).set(auth(deoc))) as unknown as
      { activity: { actorName: string; action: string }[] };
    expect(d.activity[0]).toMatchObject({ action: 'ack.confirm', actorName: 'Citizen +91 90•••••001' });
    expect(d.activity.some((a) => a.action === 'alert.publish' && a.actorName === 'DEOC Officer (demo)')).toBe(true);
  });
});

describe('token sanity', () => {
  it('a citizen token for a deleted account is refused', async () => {
    const { app, cfg } = setup();
    const t = signCitizen(cfg, 'cit-ghost', DEVICE_A).token;
    expect((await request(app).get(`${BASE}/citizen/me`).set(device(t))).status).toBe(401);
  });
});
