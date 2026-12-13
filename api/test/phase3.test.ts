import { describe, expect, it } from 'vitest';
import request from 'supertest';
import type { Express } from 'express';
import { EnvelopeErr, SEED, routes, type RouteKey } from '@resqgrid/contracts';
import { createApp } from '../src/app';
import type { DB } from '../src/db/connection';
import { DEVICE_A, DEVICE_B, testConfig, testDb } from './helpers';

const BASE = '/api/v1';
const FAST = { BCRYPT_COST: '4', PUBLIC_AUTH_IP_LIMIT: '100000' };
const uuid = () => crypto.randomUUID();
const VUL0 = { elderly: false, disability: false, pregnant: false, children: false };

/**
 * Seed + a second block ("blk-other") with its own village, volunteer, block officer and a
 * second shelter manager, so out-of-area rules can be tested.
 */
function addOtherArea(db: DB) {
  const now = Date.now();
  db.prepare("INSERT INTO blocks (id, district_id, name, name_or) VALUES ('blk-other', ?, 'Other block', 'ଅନ୍ୟ ବ୍ଲକ')").run(SEED.district);
  db.prepare("INSERT INTO gram_panchayats (id, block_id, name, name_or) VALUES ('gp-other', 'blk-other', 'Other GP', 'ଅନ୍ୟ GP')").run();
  db.prepare("INSERT INTO villages (id, gp_id, name, name_or, lat, lng, population) VALUES ('vil-other', 'gp-other', 'Other village', 'ଅନ୍ୟ ଗ୍ରାମ', 19.9, 85.9, 500)").run();
  const hash = (db.prepare("SELECT password_hash FROM users WHERE identifier = 'deocop@demo'").get() as { password_hash: string }).password_hash;
  const ins = db.prepare(`INSERT INTO users (id, identifier, name, password_hash, role, jurisdiction_type, jurisdiction_id, created_at)
                          VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
  ins.run('usr-vol-other', 'volother@demo', 'Volunteer Other', hash, 'volunteer', 'village', 'vil-other', now);
  ins.run('usr-block-other', 'blockother@demo', 'Block Officer Other', hash, 'block_officer', 'block', 'blk-other', now);
  ins.run('usr-shelter-other', 'shelterother@demo', 'Manager Other', hash, 'shelter_manager', 'village', SEED.villageA, now);
}

function setup(overrides: Record<string, string> = {}) {
  const db = testDb();
  addOtherArea(db);
  const cfg = testConfig({ ...FAST, ...overrides });
  return { db, app: createApp({ db, cfg }) };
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
async function guest(app: Express, villageId: string = SEED.villageA, deviceId = DEVICE_B): Promise<string> {
  const res = await request(app).post(`${BASE}/auth/guest`).send({ deviceId, villageId, lang: 'or' });
  expect(res.status).toBe(200);
  return res.body.data.token as string;
}
const sosBody = (over: Record<string, unknown> = {}) => ({
  clientId: uuid(), villageId: SEED.villageA, type: 'medical', peopleCount: 2, vulnerability: { ...VUL0, elderly: true }, ...over,
});
type Sos = { id: string; source: string; priority: string; status: string; callbackPhone: string | null; assignedAt: number | null; resolvedAt: number | null };
type Task = { id: string; status: string; sosId: string; callbackPhone: string | null; title: string };

// ── create ────────────────────────────────────────────────────────────────────
describe('createSos', () => {
  it('derives source and priority from the actor and request', async () => {
    const { app } = setup();
    const cit = await citizen(app);
    const a = data('createSos', await request(app).post(`${BASE}/sos`).set(device(cit)).send(sosBody({ callbackPhone: '9999999999' }))) as Sos;
    expect(a.source).toBe('citizen_app');
    expect(a.priority).toBe('critical'); // medical + elderly
    expect(a.callbackPhone).toBe('+919000000001'); // own number, the device-sent one is ignored

    const g = await guest(app);
    const b = data('createSos', await request(app).post(`${BASE}/sos`).set(device(g, DEVICE_B))
      .send(sosBody({ type: 'food_water', vulnerability: VUL0 }))) as Sos;
    expect(b.source).toBe('citizen_guest');
    expect(b.priority).toBe('normal');

    const vol = await staff(app, 'volunteer@demo');
    const c = data('createSos', await request(app).post(`${BASE}/sos`).set(auth(vol)).send(sosBody({ type: 'trapped', vulnerability: VUL0 }))) as Sos;
    expect(c.source).toBe('volunteer_assisted');
    expect(c.priority).toBe('critical');

    const deoc = await staff(app, 'deocop@demo');
    const d = data('createSos', await request(app).post(`${BASE}/sos`).set(auth(deoc))
      .send(sosBody({ type: 'evacuation', peopleCount: 12, vulnerability: VUL0, callbackPhone: '9876543210' }))) as Sos;
    expect(d.source).toBe('phone_logged');
    expect(d.priority).toBe('high');
    expect(d.callbackPhone).toBe('+919876543210');
  });

  it('guest cannot use another village; collector cannot create', async () => {
    const { app } = setup();
    const g = await guest(app);
    const r = await request(app).post(`${BASE}/sos`).set(device(g, DEVICE_B)).send(sosBody({ villageId: SEED.villageB }));
    expect(r.status).toBe(403);
    const col = await staff(app, 'deo@demo');
    expect((await request(app).post(`${BASE}/sos`).set(auth(col)).send(sosBody())).status).toBe(403);
  });

  it('same clientId returns the same request, no second row', async () => {
    const { app, db } = setup();
    const cit = await citizen(app);
    const body = sosBody();
    const a = data('createSos', await request(app).post(`${BASE}/sos`).set(device(cit)).send(body)) as Sos;
    const b = data('createSos', await request(app).post(`${BASE}/sos`).set(device(cit)).send(body)) as Sos;
    expect(b.id).toBe(a.id);
    expect((db.prepare('SELECT COUNT(*) AS n FROM sos_requests').get() as { n: number }).n).toBe(1);
  });
});

// ── mySos isolation ───────────────────────────────────────────────────────────
describe('mySos', () => {
  it('each phone sees only its own requests', async () => {
    const { app } = setup();
    const cit = await citizen(app);
    const g = await guest(app);
    await request(app).post(`${BASE}/sos`).set(device(cit)).send(sosBody());
    await request(app).post(`${BASE}/sos`).set(device(g, DEVICE_B)).send(sosBody({ type: 'other', vulnerability: VUL0 }));
    const mine = data('mySos', await request(app).get(`${BASE}/sos/mine`).set(device(cit))) as { type: string }[];
    const theirs = data('mySos', await request(app).get(`${BASE}/sos/mine`).set(device(g, DEVICE_B))) as { type: string }[];
    expect(mine.map((m) => m.type)).toEqual(['medical']);
    expect(theirs.map((m) => m.type)).toEqual(['other']);
    // staff cannot call it
    expect((await request(app).get(`${BASE}/sos/mine`).set(auth(await staff(app, 'deocop@demo')))).status).toBe(403);
  });
});

// ── the full loop ─────────────────────────────────────────────────────────────
describe('SOS loop: received → verified → assigned → in progress → resolved', () => {
  it('moves the SOS with the task and records the timeline', async () => {
    const { app } = setup();
    const cit = await citizen(app);
    const deoc = await staff(app, 'deocop@demo');
    const vol = await staff(app, 'volunteer@demo');
    const sos = data('createSos', await request(app).post(`${BASE}/sos`).set(device(cit)).send(sosBody())) as Sos;

    // assign before verify is refused
    const early = await request(app).post(`${BASE}/sos/${sos.id}/assign`).set(auth(deoc)).send({ volunteerUserId: SEED.users.volunteer });
    expect(early.status).toBe(409);
    expect(errOf(early).message).toMatch(/Verify it first/);

    expect((data('verifySos', await request(app).post(`${BASE}/sos/${sos.id}/verify`).set(auth(deoc))) as Sos).status).toBe('verified');
    const task = data('assignSos', await request(app).post(`${BASE}/sos/${sos.id}/assign`).set(auth(deoc))
      .send({ volunteerUserId: SEED.users.volunteer })) as Task;
    expect(task.status).toBe('assigned');
    expect(task.title).toBe('Medical help: 2 people, elderly');
    expect(task.callbackPhone).toBe('+919000000001');

    // resolve straight from assigned is refused
    const jump = await request(app).post(`${BASE}/tasks/${task.id}/transition`).set(auth(vol)).send({ to: 'resolved', note: 'done' });
    expect(jump.status).toBe(409);

    await request(app).post(`${BASE}/tasks/${task.id}/transition`).set(auth(vol)).send({ to: 'accepted' }).expect(200);
    expect((data('getSos', await request(app).get(`${BASE}/sos/${sos.id}`).set(auth(deoc))) as Sos).status).toBe('in_progress');
    await request(app).post(`${BASE}/tasks/${task.id}/transition`).set(auth(vol)).send({ to: 'on_the_way' }).expect(200);
    await request(app).post(`${BASE}/tasks/${task.id}/transition`).set(auth(vol)).send({ to: 'reached' }).expect(200);

    // resolve without a note → 400
    expect((await request(app).post(`${BASE}/tasks/${task.id}/transition`).set(auth(vol)).send({ to: 'resolved' })).status).toBe(400);
    const done = data('transitionTask', await request(app).post(`${BASE}/tasks/${task.id}/transition`).set(auth(vol))
      .send({ to: 'resolved', note: 'Taken to the shelter, first aid given' })) as Task;
    expect(done.status).toBe('resolved');

    const after = data('getSos', await request(app).get(`${BASE}/sos/${sos.id}`).set(auth(deoc))) as Sos;
    expect(after.status).toBe('resolved');
    expect(after.resolvedAt).not.toBeNull();
    expect(after.assignedAt).not.toBeNull();

    const [mine] = data('mySos', await request(app).get(`${BASE}/sos/mine`).set(device(cit))) as { status: string; assigneeName: string; timeline: { status: string; at: number }[] }[];
    expect(mine!.status).toBe('resolved');
    expect(mine!.assigneeName).toBe('Volunteer (demo)');
    expect(mine!.timeline.map((t) => t.status)).toEqual(['received', 'verified', 'assigned', 'in_progress', 'resolved']);
    const times = mine!.timeline.map((t) => t.at);
    expect([...times].sort((a, b) => a - b)).toEqual(times);

    // dashboard KPIs
    const dash = data('dashboard', await request(app).get(`${BASE}/dashboard?jurisdictionId=${SEED.district}`).set(auth(deoc))) as {
      kpis: { sosOpen: number; sosResolved: number; assignMedianSec: number | null };
    };
    expect(dash.kpis.sosOpen).toBe(0);
    expect(dash.kpis.sosResolved).toBe(1);
    expect(typeof dash.kpis.assignMedianSec).toBe('number');

    // audit trail of the SOS
    const audit = data('audit', await request(app).get(`${BASE}/audit?entityType=sos&entityId=${sos.id}`).set(auth(deoc))) as { action: string; actorName: string }[];
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(['sos.create', 'sos.verify', 'sos.assign', 'sos.in_progress', 'sos.resolve']));
    expect(audit.find((a) => a.action === 'sos.create')!.actorName).toMatch(/^Citizen \+91 90•••••001$/);
  });
});

// ── area and role rules ───────────────────────────────────────────────────────
describe('area and role rules', () => {
  it('a volunteer outside the village cannot be assigned', async () => {
    const { app } = setup();
    const deoc = await staff(app, 'deocop@demo');
    const sos = data('createSos', await request(app).post(`${BASE}/sos`).set(auth(deoc)).send(sosBody())) as Sos;
    await request(app).post(`${BASE}/sos/${sos.id}/verify`).set(auth(deoc)).expect(200);
    const r = await request(app).post(`${BASE}/sos/${sos.id}/assign`).set(auth(deoc)).send({ volunteerUserId: 'usr-vol-other' });
    expect(r.status).toBe(400);
    expect(errOf(r).message).toBe('This volunteer does not cover that village');
  });

  it('a block officer cannot act on another block', async () => {
    const { app } = setup();
    const deoc = await staff(app, 'deocop@demo');
    const other = await staff(app, 'blockother@demo');
    const sos = data('createSos', await request(app).post(`${BASE}/sos`).set(auth(deoc)).send(sosBody())) as Sos;
    expect((await request(app).post(`${BASE}/sos/${sos.id}/verify`).set(auth(other))).status).toBe(404);
    expect((await request(app).get(`${BASE}/sos?jurisdictionId=${SEED.block}`).set(auth(other))).status).toBe(403);
  });

  it('another volunteer cannot read or move the task', async () => {
    const { app } = setup();
    const deoc = await staff(app, 'deocop@demo');
    const sos = data('createSos', await request(app).post(`${BASE}/sos`).set(auth(deoc)).send(sosBody({ villageId: 'vil-other' }))) as Sos;
    await request(app).post(`${BASE}/sos/${sos.id}/verify`).set(auth(deoc)).expect(200);
    const task = data('assignSos', await request(app).post(`${BASE}/sos/${sos.id}/assign`).set(auth(deoc)).send({ volunteerUserId: 'usr-vol-other' })) as Task;
    const vol = await staff(app, 'volunteer@demo');
    expect((await request(app).get(`${BASE}/tasks/${task.id}`).set(auth(vol))).status).toBe(404);
    expect((await request(app).post(`${BASE}/tasks/${task.id}/transition`).set(auth(vol)).send({ to: 'accepted' })).status).toBe(404);
  });

  it('escalate then re-assign marks the old task escalated', async () => {
    const { app, db } = setup();
    const deoc = await staff(app, 'deocop@demo');
    const sos = data('createSos', await request(app).post(`${BASE}/sos`).set(auth(deoc)).send(sosBody())) as Sos;
    await request(app).post(`${BASE}/sos/${sos.id}/verify`).set(auth(deoc)).expect(200);
    const first = data('assignSos', await request(app).post(`${BASE}/sos/${sos.id}/assign`).set(auth(deoc)).send({ volunteerUserId: SEED.users.volunteer })) as Task;
    const esc = data('escalateSos', await request(app).post(`${BASE}/sos/${sos.id}/escalate`).set(auth(deoc))
      .send({ reason: 'Boat needed', to: 'seoc' })) as Sos & { escalatedTo: string };
    expect(esc.status).toBe('escalated');
    expect(esc.escalatedTo).toBe('seoc');
    const second = data('assignSos', await request(app).post(`${BASE}/sos/${sos.id}/assign`).set(auth(deoc))
      .send({ volunteerUserId: SEED.users.volunteer, priority: 'critical' })) as Task & { priority: string };
    expect(second.id).not.toBe(first.id);
    expect(second.priority).toBe('critical');
    expect((db.prepare('SELECT status FROM tasks WHERE id = ?').get(first.id) as { status: string }).status).toBe('escalated');
  });

  it('marks duplicates only against another request in the area', async () => {
    const { app } = setup();
    const deoc = await staff(app, 'deocop@demo');
    const a = data('createSos', await request(app).post(`${BASE}/sos`).set(auth(deoc)).send(sosBody())) as Sos;
    const b = data('createSos', await request(app).post(`${BASE}/sos`).set(auth(deoc)).send(sosBody())) as Sos;
    expect((await request(app).post(`${BASE}/sos/${b.id}/duplicate`).set(auth(deoc)).send({ duplicateOf: b.id })).status).toBe(400);
    const dup = data('duplicateSos', await request(app).post(`${BASE}/sos/${b.id}/duplicate`).set(auth(deoc)).send({ duplicateOf: a.id })) as Sos;
    expect(dup.status).toBe('duplicate');
    expect((await request(app).post(`${BASE}/sos/${b.id}/verify`).set(auth(deoc))).status).toBe(409);
  });
});

// ── volunteers and tasks ──────────────────────────────────────────────────────
describe('volunteers and task lists', () => {
  it('lists volunteers in the area, nearest first', async () => {
    const { app } = setup();
    const deoc = await staff(app, 'deocop@demo');
    const list = data('listVolunteers', await request(app).get(`${BASE}/volunteers?villageId=${SEED.villageA}`).set(auth(deoc))) as { id: string; distanceM: number }[];
    expect(list.map((v) => v.id)).toEqual([SEED.users.volunteer, 'usr-vol-other']);
    expect(list[0]!.distanceM).toBe(0);
    const block = await staff(app, 'block@demo');
    const mine = data('listVolunteers', await request(app).get(`${BASE}/volunteers`).set(auth(block))) as { id: string; distanceM: number | null }[];
    expect(mine.map((v) => v.id)).toEqual([SEED.users.volunteer]);
    expect(mine[0]!.distanceM).toBeNull();
  });

  it('orders my tasks: open by priority, then resolved', async () => {
    const { app } = setup();
    const deoc = await staff(app, 'deocop@demo');
    const vol = await staff(app, 'volunteer@demo');
    const mk = async (over: Record<string, unknown>) => {
      const s = data('createSos', await request(app).post(`${BASE}/sos`).set(auth(deoc)).send(sosBody(over))) as Sos;
      await request(app).post(`${BASE}/sos/${s.id}/verify`).set(auth(deoc)).expect(200);
      return data('assignSos', await request(app).post(`${BASE}/sos/${s.id}/assign`).set(auth(deoc)).send({ volunteerUserId: SEED.users.volunteer })) as Task;
    };
    const normal = await mk({ type: 'other', vulnerability: VUL0 });
    const critical = await mk({ type: 'trapped', vulnerability: VUL0 });
    const finished = await mk({ type: 'food_water', vulnerability: VUL0 });
    for (const to of ['accepted', 'on_the_way', 'reached']) {
      await request(app).post(`${BASE}/tasks/${finished.id}/transition`).set(auth(vol)).send({ to }).expect(200);
    }
    await request(app).post(`${BASE}/tasks/${finished.id}/transition`).set(auth(vol)).send({ to: 'resolved', note: 'ok' }).expect(200);
    const list = data('myTasks', await request(app).get(`${BASE}/tasks/mine`).set(auth(vol))) as Task[];
    expect(list.map((t) => t.id)).toEqual([critical.id, normal.id, finished.id]);
  });
});

// ── assisted sign-up ──────────────────────────────────────────────────────────
describe('assisted sign-up', () => {
  const body = { phone: '9812345678', name: 'Resident', villageId: SEED.villageA, lang: 'or', profile: { ...VUL0, elderly: true, fisherfolk: false, farmer: false } };
  it('creates a citizen vouched by the volunteer; duplicate number 409; other village 403', async () => {
    const { app } = setup();
    const vol = await staff(app, 'volunteer@demo');
    const c = data('assistedSignup', await request(app).post(`${BASE}/citizen/assisted`).set(auth(vol)).send(body)) as { createdVia: string; phoneMasked: string };
    expect(c.createdVia).toBe('assisted');
    expect(c.phoneMasked).toBe('+91 98•••••678');
    const again = await request(app).post(`${BASE}/citizen/assisted`).set(auth(vol)).send(body);
    expect(again.status).toBe(409);
    expect(errOf(again).message).toBe('This number is already registered');
    expect((await request(app).post(`${BASE}/citizen/assisted`).set(auth(vol)).send({ ...body, phone: '9812345679', villageId: 'vil-other' })).status).toBe(403);
    // the resident can later log in with OTP on that number
    const otp = await request(app).post(`${BASE}/auth/citizen/otp`).send({ phone: '9812345678', lang: 'or' });
    const v = await request(app).post(`${BASE}/auth/citizen/verify`)
      .send({ otpRequestId: otp.body.data.otpRequestId, phone: '9812345678', otp: otp.body.data.demoOtp, deviceId: DEVICE_B });
    expect(v.body.data.isNew).toBe(false);
  });
});

// ── shelter updates ───────────────────────────────────────────────────────────
describe('updateShelter', () => {
  const upd = (over: Record<string, unknown> = {}) => ({
    clientId: uuid(), shelterId: SEED.shelterA, occupancy: 180,
    supplies: { food: 'ok', water: 'low', med: 'ok', power: 'ok', toilets: 'ok' },
    readiness: { doors: true, generator: true, firstAid: true }, ...over,
  });
  it('own manager updates; over capacity 409; other manager 403; idempotent', async () => {
    const { app, db } = setup();
    const mgr = await staff(app, 'shelter@demo');
    const body = upd({ newNeed: { item: 'Water packets', quantity: 200 } });
    const s = data('updateShelter', await request(app).post(`${BASE}/shelters/${SEED.shelterA}/update`).set(auth(mgr)).send(body)) as {
      occupancy: number; status: string; openNeeds: unknown[]; supplies: { water: string };
    };
    expect(s.occupancy).toBe(180);
    expect(s.status).toBe('filling');
    expect(s.supplies.water).toBe('low');
    expect(s.openNeeds).toHaveLength(1);
    await request(app).post(`${BASE}/shelters/${SEED.shelterA}/update`).set(auth(mgr)).send(body).expect(200);
    expect((db.prepare('SELECT COUNT(*) AS n FROM shelter_updates').get() as { n: number }).n).toBe(1);

    const over = await request(app).post(`${BASE}/shelters/${SEED.shelterA}/update`).set(auth(mgr)).send(upd({ occupancy: 999 }));
    expect(over.status).toBe(409);
    expect(errOf(over).message).toMatch(/Occupancy is more than capacity/);
    const other = await staff(app, 'shelterother@demo');
    expect((await request(app).post(`${BASE}/shelters/${SEED.shelterA}/update`).set(auth(other)).send(upd())).status).toBe(403);
    const mismatch = await request(app).post(`${BASE}/shelters/other/update`).set(auth(mgr)).send(upd());
    expect(mismatch.status).toBe(400);
  });
});

// ── /sync ─────────────────────────────────────────────────────────────────────
describe('/sync', () => {
  it('processes a mixed batch item by item', async () => {
    const { app, db } = setup();
    // publish the draft alert so a citizen ack is valid
    const col = await staff(app, 'deo@demo');
    const deoc = await staff(app, 'deocop@demo');
    await request(app).post(`${BASE}/alerts/${SEED.alertDraft}/approve`).set(auth(col)).expect(200);
    await request(app).post(`${BASE}/alerts/${SEED.alertDraft}/publish`).set(auth(deoc)).expect(200);

    // a task assigned to the demo volunteer, which the citizen must not be able to move
    const s0 = data('createSos', await request(app).post(`${BASE}/sos`).set(auth(deoc)).send(sosBody())) as Sos;
    await request(app).post(`${BASE}/sos/${s0.id}/verify`).set(auth(deoc)).expect(200);
    const task = data('assignSos', await request(app).post(`${BASE}/sos/${s0.id}/assign`).set(auth(deoc)).send({ volunteerUserId: SEED.users.volunteer })) as Task;

    const cit = await citizen(app);
    const createdAt = Date.now() - 10 * 60_000; // tapped Send 10 min ago, offline
    const sos = sosBody();
    const ackId = uuid();
    const items = [
      { clientId: sos.clientId, kind: 'sos.create', createdAt, payload: sos },
      { clientId: sos.clientId, kind: 'sos.create', createdAt, payload: sos },
      { clientId: ackId, kind: 'ack.confirm', createdAt, payload: { clientId: ackId, alertId: SEED.alertDraft, villageId: SEED.villageA, source: 'citizen' } },
      { clientId: uuid(), kind: 'task.update', createdAt, payload: { taskId: task.id, to: 'accepted' } },
    ];
    const shelterId = uuid();
    items.push({ clientId: shelterId, kind: 'shelter.update', createdAt, payload: {
      clientId: shelterId, shelterId: SEED.shelterA, occupancy: 999,
      supplies: { food: 'ok', water: 'ok', med: 'ok', power: 'ok', toilets: 'ok' }, readiness: { doors: true, generator: true, firstAid: true },
    } as never });

    const res = data('sync', await request(app).post(`${BASE}/sync`).set(device(cit)).send({ deviceId: DEVICE_A, items })) as {
      results: { clientId: string; status: string; serverId?: string; error?: { code: string } }[];
    };
    expect(res.results.map((r) => r.status)).toEqual(['accepted', 'duplicate', 'accepted', 'rejected', 'rejected']);
    expect(res.results[1]!.serverId).toBe(res.results[0]!.serverId);
    expect(res.results[3]!.error!.code).toBe('FORBIDDEN');
    expect(res.results[4]!.error!.code).toBe('FORBIDDEN'); // a citizen is not this shelter's manager

    const row = db.prepare('SELECT created_at, received_at, source FROM sos_requests WHERE client_id = ?').get(sos.clientId) as { created_at: number; received_at: number; source: string };
    expect(row.created_at).toBe(createdAt);
    expect(row.received_at).toBeGreaterThan(createdAt);
    expect(row.source).toBe('citizen_app');
    expect((db.prepare('SELECT status FROM tasks WHERE id = ?').get(task.id) as { status: string }).status).toBe('assigned');
  });

  it('shelter over capacity via sync is rejected CONFLICT; a task replay is a duplicate', async () => {
    const { app } = setup();
    const mgr = await staff(app, 'shelter@demo');
    const id = uuid();
    const r1 = data('sync', await request(app).post(`${BASE}/sync`).set(auth(mgr)).send({ deviceId: DEVICE_A, items: [{
      clientId: id, kind: 'shelter.update', createdAt: Date.now(), payload: {
        clientId: id, shelterId: SEED.shelterA, occupancy: 999,
        supplies: { food: 'ok', water: 'ok', med: 'ok', power: 'ok', toilets: 'ok' }, readiness: { doors: true, generator: true, firstAid: true } } }] })) as {
      results: { status: string; error?: { code: string } }[];
    };
    expect(r1.results[0]).toMatchObject({ status: 'rejected', error: { code: 'CONFLICT' } });

    const deoc = await staff(app, 'deocop@demo');
    const vol = await staff(app, 'volunteer@demo');
    const s = data('createSos', await request(app).post(`${BASE}/sos`).set(auth(deoc)).send(sosBody())) as Sos;
    await request(app).post(`${BASE}/sos/${s.id}/verify`).set(auth(deoc)).expect(200);
    const task = data('assignSos', await request(app).post(`${BASE}/sos/${s.id}/assign`).set(auth(deoc)).send({ volunteerUserId: SEED.users.volunteer })) as Task;
    const item = { clientId: uuid(), kind: 'task.update', createdAt: Date.now(), payload: { taskId: task.id, to: 'accepted' } };
    const a = data('sync', await request(app).post(`${BASE}/sync`).set(auth(vol)).send({ deviceId: DEVICE_A, items: [item] })) as { results: { status: string }[] };
    const b = data('sync', await request(app).post(`${BASE}/sync`).set(auth(vol)).send({ deviceId: DEVICE_A, items: [item] })) as { results: { status: string }[] };
    expect(a.results[0]!.status).toBe('accepted');
    expect(b.results[0]!.status).toBe('duplicate');
  });

  it('a batch from another phone than the token → 401', async () => {
    const { app } = setup();
    const cit = await citizen(app);
    const res = await request(app).post(`${BASE}/sync`).set(device(cit)).send({ deviceId: DEVICE_B, items: [
      { clientId: '0e3a6b9c-1d2e-4f30-9a4b-5c6d7e8f9a0b', kind: 'sos.create', createdAt: Date.now(),
        payload: sosBody({ clientId: '0e3a6b9c-1d2e-4f30-9a4b-5c6d7e8f9a0b' }) },
    ] });
    expect(res.status).toBe(401);
    expect(errOf(res).code).toBe('AUTH');
  });
});
