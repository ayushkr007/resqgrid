#!/usr/bin/env node
// ResQGrid test matrix T01–T35 + security extras S01–S07 (Phase 6). Node 22+, no dependencies.
//
//   node tools/qa/test-matrix.mjs
//
// Starts its OWN API on port 4300 with a temporary, freshly seeded database (it never touches the dev
// API on :4000 or its database), runs every API-level case through the public HTTP API exactly like the
// apps do (Bearer tokens, X-Device-Id, /sync), restarts the API twice (DEMO_MODE=false; a low per-IP
// limit), then stops the server and deletes the temporary database — also on failure or Ctrl+C.
//
// Two cases cannot be produced through the API and use a documented shortcut:
//   T18  moves the shelter's last_verified_at 3 h back in the temp DB (better-sqlite3) to make it stale.
//   T33  signs a citizen token that expired an hour ago with the same JWT_SECRET (jsonwebtoken).
//
// Output: one line per case — PASS / FAIL / COVERED-BY <script> / MANUAL — and exit code 1 on any FAIL.
// UI-only cases are covered by tools/qa/checkpoint-ic2.mjs, checkpoint-ic3.mjs, checkpoint-ic4-tail.mjs
// and stale-sw-check.mjs (see docs/TEST-MATRIX.md).
import { spawn } from 'node:child_process';
import { request as httpRequest } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../..', import.meta.url));
const API_DIR = join(ROOT, 'api');
const req = createRequire(join(API_DIR, 'package.json'));
const jwt = req('jsonwebtoken');
const Database = req('better-sqlite3');
const TSX = join(ROOT, 'node_modules', '.bin', 'tsx');

const PORT = Number(process.env.MATRIX_PORT ?? 4300);
const BASE = `http://127.0.0.1:${PORT}/api/v1`;
const TMP = mkdtempSync(join(tmpdir(), 'rqg-matrix-'));
const DB_PATH = join(TMP, 'matrix.db');
const SECRET = randomBytes(32).toString('hex');

const SEED = {
  district: 'dist-puri', block: 'blk-brahmagiri', villageA: 'vil-arakhakuda', villageB: 'vil-puri-b',
  shelter: 'shl-arakhakuda-1', alert: 'alt-cyclone-daya', volunteer: 'usr-volunteer',
};
const BASE_ENV = {
  NODE_ENV: 'development', PORT: String(PORT), DATABASE_URL: DB_PATH, JWT_SECRET: SECRET, DEMO_MODE: 'true',
  BCRYPT_COST: '4', LOG_LEVEL: 'silent', OTP_TTL_SEC: '30', PUBLIC_AUTH_IP_LIMIT: '100000', LOGIN_LIMIT_PER_MIN: '1000',
  AI_PROVIDER: 'none', SMS_PROVIDER: 'demo',
};

// ── process handling ─────────────────────────────────────────────────────────
let server = null;
function cleanup() {
  if (server && server.exitCode === null) { try { process.kill(-server.pid, 'SIGTERM'); } catch { /* gone */ } }
  server = null;
  try { rmSync(TMP, { recursive: true, force: true }); } catch { /* ignore */ }
}
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { cleanup(); process.exit(130); });
process.on('exit', cleanup);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function run(cmd, args, env) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd: API_DIR, env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
    p.on('exit', (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} ${args.join(' ')} failed:\n${out}`))));
  });
}
async function startApi(extraEnv = {}) {
  await stopApi();
  let log = '';
  server = spawn(TSX, ['src/index.ts'], { cwd: API_DIR, env: { ...process.env, ...BASE_ENV, ...extraEnv }, stdio: ['ignore', 'pipe', 'pipe'], detached: true });
  server.stdout.on('data', (d) => (log += d)); server.stderr.on('data', (d) => (log += d));
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`${BASE}/health`)).ok) return; } catch { /* not up yet */ }
    if (server.exitCode !== null) throw new Error(`API exited early:\n${log}`);
    await sleep(200);
  }
  throw new Error(`API did not start on :${PORT}\n${log}`);
}
async function stopApi() {
  if (!server) return;
  const s = server; server = null;
  try { process.kill(-s.pid, 'SIGTERM'); } catch { return; }
  for (let i = 0; i < 50 && s.exitCode === null; i++) await sleep(100);
}

// ── HTTP helpers (same envelope the apps read) ───────────────────────────────
async function api(method, path, { token, device, body, headers = {} } = {}) {
  const h = { ...headers };
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (token) h.Authorization = `Bearer ${token}`;
  if (device) h['X-Device-Id'] = device;
  const res = await fetch(BASE + path, { method, headers: h, body: body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)) });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  return { status: res.status, headers: res.headers, json, data: json?.data, error: json?.error };
}
// Conditional GET sent the way a browser's HTTP cache revalidates (If-None-Match only). Node's fetch() adds
// "Cache-Control: no-cache" to any request with a manual If-None-Match (Fetch spec), which correctly
// disables 304 on the server, so this check uses node:http instead.
function conditionalGet(path, token, etag) {
  return new Promise((resolve, reject) => {
    const r = httpRequest(BASE + path, { method: 'GET', headers: { Authorization: `Bearer ${token}`, 'If-None-Match': etag } }, (res) => {
      res.resume(); res.on('end', () => resolve({ status: res.statusCode, etag: res.headers.etag }));
    });
    r.on('error', reject); r.end();
  });
}
const staffTokens = {};
async function staff(identifier) {
  if (!staffTokens[identifier]) {
    const r = await api('POST', '/auth/demo-switch', { body: { identifier } });
    if (r.status !== 200) throw new Error(`demo-switch ${identifier}: ${r.status} ${JSON.stringify(r.json)}`);
    staffTokens[identifier] = r.data.token;
  }
  return staffTokens[identifier];
}
async function otpLogin(phone, device = randomUUID()) {
  const o = await api('POST', '/auth/citizen/otp', { body: { phone, lang: 'en' } });
  if (o.status !== 200) throw new Error(`otp ${phone}: ${o.status} ${JSON.stringify(o.json)}`);
  const v = await api('POST', '/auth/citizen/verify', { body: { otpRequestId: o.data.otpRequestId, phone, otp: o.data.demoOtp, deviceId: device } });
  if (v.status !== 200) throw new Error(`verify ${phone}: ${v.status} ${JSON.stringify(v.json)}`);
  return { token: v.data.token, device, citizen: v.data.citizen, isNew: v.data.isNew };
}
const vul = { elderly: true, disability: false, pregnant: false, children: false };
const sosPayload = (clientId, villageId = SEED.villageA, extra = {}) => ({ clientId, villageId, type: 'medical', peopleCount: 2, vulnerability: vul, ...extra });
const sosItem = (clientId, villageId) => ({ clientId, kind: 'sos.create', createdAt: Date.now(), payload: sosPayload(clientId, villageId) });
const supplies = (water = 'low') => ({ food: 'ok', water, med: 'ok', power: 'ok', toilets: 'ok' });
const readiness = { doors: true, generator: true, firstAid: true };
const dashboard = async (token) => api('GET', `/dashboard?jurisdictionId=${SEED.district}`, { token });

// ── reporting ────────────────────────────────────────────────────────────────
const results = [];
function line(id, verdict, title, evidence = '') {
  results.push({ id, verdict, title, evidence });
  console.log(`${id.padEnd(4)} ${verdict.padEnd(10)} ${title}${evidence ? ` — ${evidence}` : ''}`);
}
async function test(id, title, fn) {
  try {
    const evidence = await fn();
    line(id, 'PASS', title, evidence ?? '');
  } catch (e) {
    line(id, 'FAIL', title, e instanceof Error ? e.message.split('\n')[0] : String(e));
  }
}
function expect(cond, msg) { if (!cond) throw new Error(msg); }
const covered = (id, title, by) => line(id, 'COVERED-BY', title, by);
const manual = (id, title, steps) => line(id, 'MANUAL', title, steps);

// ── run ──────────────────────────────────────────────────────────────────────
async function main() {
  console.log(`ResQGrid test matrix — own API on :${PORT}, temp DB ${DB_PATH}\n`);
  await run(TSX, ['src/db/seed.ts'], BASE_ENV);
  await startApi();

  // T28 needs a code older than OTP_TTL_SEC (30 s): request it now, verify near the end.
  const t28Phone = '9000000004';
  const t28 = await api('POST', '/auth/citizen/otp', { body: { phone: t28Phone, lang: 'en' } });
  const t28At = Date.now();

  const ctx = {};

  await test('T01', 'Login routing: 5 demo accounts, roles and areas', async () => {
    const want = {
      'deo@demo': ['collector', 'district'], 'deocop@demo': ['deoc_officer', 'district'], 'block@demo': ['block_officer', 'block'],
      'volunteer@demo': ['volunteer', 'village'], 'shelter@demo': ['shelter_manager', 'village'],
    };
    const seen = [];
    for (const [id, [role, jType]] of Object.entries(want)) {
      const r = await api('POST', '/auth/login', { body: { identifier: id, password: 'demo123' } });
      expect(r.status === 200, `${id} login ${r.status}`);
      expect(r.data.user.role === role && r.data.user.jurisdiction.type === jType, `${id} got ${r.data.user.role}/${r.data.user.jurisdiction.type}`);
      staffTokens[id] = r.data.token;
      seen.push(`${role}:${r.data.user.jurisdiction.name}`);
    }
    const bad = await api('POST', '/auth/login', { body: { identifier: 'deocop@demo', password: 'wrong-pass' } });
    expect(bad.status === 401, `wrong password gave ${bad.status}`);
    return `${seen.join(', ')}; wrong password → 401 (surface routing COVERED-BY checkpoint-ic2.mjs)`;
  });

  await test('T02', 'Jurisdiction: block officer limited to its block', async () => {
    const blk = await staff('block@demo');
    const d = await dashboard(blk);
    expect(d.status === 403 && d.error.code === 'FORBIDDEN', `district dashboard gave ${d.status}`);
    const own = await api('GET', `/dashboard?jurisdictionId=${SEED.block}`, { token: blk });
    expect(own.status === 200, `own block dashboard gave ${own.status}`);
    const other = await api('GET', '/timeline/village/vil-not-in-area', { token: blk });
    expect(other.status === 404 || other.status === 403, `unknown village gave ${other.status}`);
    const vol = await staff('volunteer@demo');
    const v = await dashboard(vol);
    expect(v.status === 403, `volunteer dashboard gave ${v.status}`);
    return `district dashboard 403 FORBIDDEN, own block 200, other village ${other.status}, volunteer 403`;
  });

  await test('T04', 'SIMULATED guard: every alert is a drill', async () => {
    const r = await api('GET', '/alerts', { token: await staff('deocop@demo') });
    expect(r.status === 200 && r.data.length > 0, 'no alerts');
    expect(r.data.every((a) => a.demoSimulated === true), 'an alert has demoSimulated false');
    return `${r.data.length} alert(s), all demoSimulated:true; DB CHECK(demo_simulated=1) is tested in api/test/db.test.ts; banner on every surface COVERED-BY checkpoint-ic2.mjs`;
  });

  await test('T03', 'Alert publish: approve (Collector) → publish (DEOC) → citizen sees it', async () => {
    const deoc = await staff('deocop@demo');
    const early = await api('POST', `/alerts/${SEED.alert}/publish`, { token: deoc });
    expect(early.status === 409, `publish before approval gave ${early.status}`);
    const ap = await api('POST', `/alerts/${SEED.alert}/approve`, { token: await staff('deo@demo') });
    expect(ap.status === 200 && ap.data.status === 'approved', `approve ${ap.status}`);
    const pub = await api('POST', `/alerts/${SEED.alert}/publish`, { token: deoc });
    expect(pub.status === 200 && pub.data.status === 'published', `publish ${pub.status}`);
    const guest = await api('POST', '/auth/guest', { body: { deviceId: randomUUID(), villageId: SEED.villageA, lang: 'or' } });
    const g = guest.data;
    const dev = JSON.parse(Buffer.from(g.token.split('.')[1], 'base64url').toString()).deviceId;
    const act = await api('GET', `/alerts/active?villageId=${SEED.villageA}`, { token: g.token, device: dev });
    expect(act.status === 200 && act.data?.id === SEED.alert && act.data.guidance.length > 0, `active alert ${act.status}`);
    return `publish before approval 409; approved → published; activeAlert(${SEED.villageA}) = ${act.data.id} with ${act.data.guidance.length} guidance rows`;
  });

  await test('T26', 'Returning citizen 9000000001: isNew false, profile kept', async () => {
    const c = await otpLogin('9000000001');
    expect(c.isNew === false, 'isNew true');
    expect(c.citizen.villageId === SEED.villageA && c.citizen.profile.elderly === true, 'profile/village missing');
    expect(c.citizen.phoneMasked.includes('•'), 'phone not masked');
    ctx.cit = c;
    return `isNew false, village ${c.citizen.villageId}, elderly+fisherfolk, phone ${c.citizen.phoneMasked}`;
  });

  await test('T25', 'First-time OTP login 9000000002 → setup village', async () => {
    const c = await otpLogin('9000000002');
    expect(c.isNew === true && c.citizen.villageId === null, `isNew ${c.isNew}, village ${c.citizen.villageId}`);
    const u = await api('PUT', '/citizen/me', { token: c.token, device: c.device, body: { villageId: SEED.villageA, lang: 'or', profile: { ...vul, fisherfolk: true, farmer: false } } });
    expect(u.status === 200 && u.data.villageId === SEED.villageA, `citizenUpdate ${u.status}`);
    return `isNew true, village null → citizenUpdate sets ${u.data.villageId}`;
  });

  await test('T05', 'Citizen ack → dashboard ackNum increments', async () => {
    const deoc = await staff('deocop@demo');
    const before = (await dashboard(deoc)).data.kpis.ackNum;
    ctx.ackClient = randomUUID();
    const a = await api('POST', '/ack', { token: ctx.cit.token, device: ctx.cit.device, body: { clientId: ctx.ackClient, alertId: SEED.alert, villageId: SEED.villageA, source: 'citizen' } });
    expect(a.status === 200 && a.data.duplicate === false, `ack ${a.status}`);
    const after = (await dashboard(deoc)).data.kpis.ackNum;
    expect(after === before + 1, `ackNum ${before} → ${after}`);
    ctx.ackNum = after;
    return `ackNum ${before} → ${after}`;
  });

  await test('T19', 'Dashboard reflects an action on the very next poll', async () => {
    // T05 already showed the first GET after the ack has the new count. The UI polls every 5 s while visible.
    const d = await dashboard(await staff('deocop@demo'));
    expect(d.data.kpis.ackNum === ctx.ackNum, 'stale KPI');
    return 'next GET after the ack already shows it (server side, no cache); UI poll interval is 5 s — ACCEPTED DEVIATION from the v1.0 plan\'s ≤3 s';
  });

  await test('T06', 'Duplicate ack: same clientId and same device counted once', async () => {
    const again = await api('POST', '/ack', { token: ctx.cit.token, device: ctx.cit.device, body: { clientId: ctx.ackClient, alertId: SEED.alert, villageId: SEED.villageA, source: 'citizen' } });
    expect(again.status === 200 && again.data.duplicate === true, `same clientId: ${again.status} dup=${again.data?.duplicate}`);
    const sameDevice = await api('POST', '/ack', { token: ctx.cit.token, device: ctx.cit.device, body: { clientId: randomUUID(), alertId: SEED.alert, villageId: SEED.villageA, source: 'citizen' } });
    expect(sameDevice.status === 200 && sameDevice.data.duplicate === true, `same device new clientId: dup=${sameDevice.data?.duplicate}`);
    const cov = await api('GET', `/ack/coverage?alertId=${SEED.alert}&jurisdictionId=${SEED.district}`, { token: await staff('deocop@demo') });
    const row = cov.data.find((r) => r.villageId === SEED.villageA);
    expect(row.citizenCount === 1, `citizenCount ${row.citizenCount}`);
    const after = (await dashboard(await staff('deocop@demo'))).data.kpis.ackNum;
    expect(after === ctx.ackNum, `ackNum moved to ${after}`);
    return `same clientId → duplicate, same device → duplicate; citizenCount 1, ackNum stays ${after}`;
  });

  await test('T20a', 'ETag: unchanged dashboard → 304', async () => {
    const deoc = await staff('deocop@demo');
    const a = await dashboard(deoc);
    const etag = a.headers.get('etag');
    expect(etag, 'no ETag header');
    const b = await conditionalGet(`/dashboard?jurisdictionId=${SEED.district}`, deoc, etag);
    expect(b.status === 304, `second GET gave ${b.status}`);
    ctx.etag = etag;
    return `ETag ${etag.slice(0, 18)}… → If-None-Match (browser-cache style) → 304`;
  });

  await test('T09', 'SOS online via /sync → accepted, mySos received', async () => {
    ctx.sosClient = randomUUID();
    const s = await api('POST', '/sync', { token: ctx.cit.token, device: ctx.cit.device, body: { deviceId: ctx.cit.device, items: [sosItem(ctx.sosClient)] } });
    expect(s.status === 200 && s.data.results[0].status === 'accepted', `sync ${s.status} ${JSON.stringify(s.data?.results)}`);
    ctx.sosId = s.data.results[0].serverId;
    const mine = await api('GET', '/sos/mine', { token: ctx.cit.token, device: ctx.cit.device });
    const m = mine.data.find((x) => x.id === ctx.sosId);
    expect(m && m.status === 'received', `mySos ${m?.status}`);
    return `accepted ${ctx.sosId.slice(0, 12)}…, mySos status received`;
  });

  await test('T20b', 'ETag: after a change → 200 with a new ETag', async () => {
    const r = await conditionalGet(`/dashboard?jurisdictionId=${SEED.district}`, await staff('deocop@demo'), ctx.etag);
    expect(r.status === 200 && r.etag !== ctx.etag, `gave ${r.status}`);
    return 'new SOS → 200, ETag changed';
  });

  await test('T11', 'Synced SOS appears in listSos and the dashboard queue', async () => {
    const deoc = await staff('deocop@demo');
    const list = await api('GET', `/sos?jurisdictionId=${SEED.district}`, { token: deoc });
    const row = list.data.find((s) => s.id === ctx.sosId);
    expect(row && row.source === 'citizen_app' && row.priority === 'critical', `row ${JSON.stringify(row)}`);
    const q = (await dashboard(deoc)).data.queue.some((s) => s.id === ctx.sosId);
    expect(q, 'not in dashboard queue');
    return `listSos source citizen_app, priority critical; in dashboard queue`;
  });

  await test('T12', 'Duplicate SOS clientId → duplicate, one row', async () => {
    const s = await api('POST', '/sync', { token: ctx.cit.token, device: ctx.cit.device, body: { deviceId: ctx.cit.device, items: [sosItem(ctx.sosClient)] } });
    expect(s.data.results[0].status === 'duplicate' && s.data.results[0].serverId === ctx.sosId, `got ${JSON.stringify(s.data.results[0])}`);
    const direct = await api('POST', '/sos', { token: ctx.cit.token, device: ctx.cit.device, body: sosPayload(ctx.sosClient) });
    expect(direct.status === 200 && direct.data.id === ctx.sosId, `POST /sos returned ${direct.data?.id}`);
    const list = await api('GET', `/sos?jurisdictionId=${SEED.district}`, { token: await staff('deocop@demo') });
    expect(list.data.filter((s) => s.clientId === ctx.sosClient).length === 1, 'more than one row');
    return 'sync → duplicate (same serverId); POST /sos → same id; 1 row';
  });

  await test('T14', 'Invalid transitions are refused', async () => {
    const deoc = await staff('deocop@demo');
    const early = await api('POST', `/sos/${ctx.sosId}/assign`, { token: deoc, body: { volunteerUserId: SEED.volunteer } });
    expect(early.status === 409 && early.error.code === 'CONFLICT', `assign before verify gave ${early.status}`);
    const v = await api('POST', `/sos/${ctx.sosId}/verify`, { token: deoc });
    expect(v.status === 200 && v.data.status === 'verified', `verify ${v.status}`);
    const a = await api('POST', `/sos/${ctx.sosId}/assign`, { token: deoc, body: { volunteerUserId: SEED.volunteer } });
    expect(a.status === 200, `assign ${a.status}`);
    ctx.taskId = a.data.id;
    const vol = await staff('volunteer@demo');
    const jump = await api('POST', `/tasks/${ctx.taskId}/transition`, { token: vol, body: { to: 'resolved', note: 'done' } });
    expect(jump.status === 409, `assigned → resolved gave ${jump.status}`);
    return `assign before verify 409 "${early.error.message.slice(0, 50)}…"; task assigned → resolved 409`;
  });

  await test('T13', 'Assign → task in the volunteer\'s list', async () => {
    const mine = await api('GET', '/tasks/mine', { token: await staff('volunteer@demo') });
    const t = mine.data.find((x) => x.id === ctx.taskId);
    expect(t && t.status === 'assigned' && t.sosId === ctx.sosId, `task ${JSON.stringify(t)}`);
    return `myTasks: "${t.title}" (${t.priority}), callback ${t.callbackPhone ? 'present' : 'none'}`;
  });

  await test('T15', 'Resolve with note → SOS resolved, timeline ends resolved', async () => {
    const vol = await staff('volunteer@demo');
    for (const to of ['accepted', 'on_the_way', 'reached']) {
      const r = await api('POST', `/tasks/${ctx.taskId}/transition`, { token: vol, body: { to } });
      expect(r.status === 200, `${to} ${r.status}`);
    }
    const noNote = await api('POST', `/tasks/${ctx.taskId}/transition`, { token: vol, body: { to: 'resolved' } });
    expect(noNote.status === 400, `resolve without note gave ${noNote.status}`);
    const r = await api('POST', `/tasks/${ctx.taskId}/transition`, { token: vol, body: { to: 'resolved', note: 'Taken to shelter' } });
    expect(r.status === 200 && r.data.status === 'resolved', `resolve ${r.status}`);
    const mine = await api('GET', '/sos/mine', { token: ctx.cit.token, device: ctx.cit.device });
    const m = mine.data.find((x) => x.id === ctx.sosId);
    const steps = m.timeline.map((s) => s.status);
    expect(m.status === 'resolved' && steps.at(-1) === 'resolved', `mySos ${m.status} ${steps}`);
    return `no note → 400; mySos resolved, timeline ${steps.join(' → ')}`;
  });

  await test('T23', 'Audit for the SOS shows each step', async () => {
    const r = await api('GET', `/audit?entityType=sos&entityId=${ctx.sosId}`, { token: await staff('deocop@demo') });
    const acts = r.data.map((e) => e.action);
    for (const want of ['sos.create', 'sos.verify', 'sos.assign']) expect(acts.includes(want), `missing ${want} in ${acts}`);
    expect(acts.some((a) => /resolve/.test(a)), `no resolve entry in ${acts}`);
    return `actions: ${[...new Set(acts)].join(', ')}`;
  });

  await test('T16', 'Shelter update 180/400 → Filling', async () => {
    const r = await api('POST', `/shelters/${SEED.shelter}/update`, { token: await staff('shelter@demo'), body: { clientId: randomUUID(), shelterId: SEED.shelter, occupancy: 180, supplies: supplies('low'), readiness } });
    expect(r.status === 200 && r.data.status === 'filling' && r.data.occupancy === 180, `update ${r.status} ${r.data?.status}`);
    return `status filling, 180/${r.data.capacity}, water ${r.data.supplies.water}`;
  });

  await test('T17', 'Over-capacity 999/400 refused (route and sync)', async () => {
    const sh = await staff('shelter@demo');
    const r = await api('POST', `/shelters/${SEED.shelter}/update`, { token: sh, body: { clientId: randomUUID(), shelterId: SEED.shelter, occupancy: 999, supplies: supplies(), readiness } });
    expect(r.status === 409 && r.error.code === 'CONFLICT', `route gave ${r.status}`);
    const cid = randomUUID();
    const s = await api('POST', '/sync', { token: sh, body: { deviceId: randomUUID(), items: [{ clientId: cid, kind: 'shelter.update', createdAt: Date.now(), payload: { clientId: cid, shelterId: SEED.shelter, occupancy: 999, supplies: supplies(), readiness } }] } });
    expect(s.status === 200 && s.data.results[0].status === 'rejected' && s.data.results[0].error.code === 'CONFLICT', `sync ${JSON.stringify(s.data?.results)}`);
    return `route 409 "${r.error.message}"; sync item rejected CONFLICT`;
  });

  await test('T18', 'Stale shelter (not verified for 3 h) → stale', async () => {
    const db = new Database(DB_PATH);
    db.pragma('busy_timeout = 5000');
    db.prepare('UPDATE shelters SET last_verified_at = ? WHERE id = ?').run(Date.now() - 3 * 3600_000, SEED.shelter);
    db.close();
    const r = await api('GET', `/shelters/${SEED.shelter}`);
    expect(r.status === 200 && r.data.status === 'stale', `status ${r.data?.status}`);
    return 'last_verified_at moved 3 h back in the temp DB (documented shortcut) → status stale (amber in C4/A5)';
  });

  await test('T21', 'Village timeline lists the events in order', async () => {
    const r = await api('GET', `/timeline/village/${SEED.villageA}`, { token: await staff('deocop@demo') });
    expect(r.status === 200, `timeline ${r.status}`);
    const kinds = r.data.entries.map((e) => e.kind);
    const order = ['alert.published', 'ack', 'sos.received', 'sos.verified', 'sos.assigned', 'sos.resolved', 'shelter.update'];
    let last = -1;
    for (const k of order) {
      const i = kinds.indexOf(k);
      expect(i > last, `${k} missing or out of order in ${kinds.join(',')}`);
      last = i;
    }
    return `${r.data.entries.length} entries; ${order.join(' → ')}`;
  });

  await test('T22', 'SITREP: verified, pending, officers', async () => {
    const now = Date.now();
    const r = await api('POST', '/sitrep', { token: await staff('deocop@demo'), body: { jurisdictionId: SEED.district, jurisdictionType: 'district', from: now - 24 * 3600_000, to: now } });
    expect(r.status === 200, `sitrep ${r.status}`);
    expect(r.data.verified.length > 0 && r.data.pending.length > 0 && r.data.officers.length > 0, 'an empty section');
    const tooLong = await api('POST', '/sitrep', { token: await staff('deocop@demo'), body: { jurisdictionId: SEED.district, jurisdictionType: 'district', from: now - 8 * 24 * 3600_000, to: now } });
    expect(tooLong.status === 400, `8-day window gave ${tooLong.status}`);
    return `${r.data.jurisdiction}: ${r.data.verified.length} verified, ${r.data.unverified.length} unverified, ${r.data.pending.length} pending, ${r.data.officers.length} officers; 8-day window → 400`;
  });

  await test('T24', 'Session survives a restart (token still valid)', async () => {
    const r = await api('GET', '/citizen/me', { token: ctx.cit.token, device: ctx.cit.device });
    expect(r.status === 200 && r.data.id === ctx.cit.citizen.id, `citizenMe ${r.status}`);
    return 'same stored token → citizenMe 200 (screen state after reload COVERED-BY checkpoint-ic3.mjs offline reload)';
  });

  await test('T27', 'Five wrong OTPs lock the request', async () => {
    const phone = '9000000003';
    const o = await api('POST', '/auth/citizen/otp', { body: { phone, lang: 'en' } });
    const wrong = o.data.demoOtp === '000000' ? '111111' : '000000';
    let lastMsg = '';
    for (let i = 0; i < 5; i++) {
      const v = await api('POST', '/auth/citizen/verify', { body: { otpRequestId: o.data.otpRequestId, phone, otp: wrong, deviceId: randomUUID() } });
      expect(v.status === 400, `wrong try ${i + 1} gave ${v.status}`);
      lastMsg = v.error.fields?.otp ?? v.error.message;
    }
    const right = await api('POST', '/auth/citizen/verify', { body: { otpRequestId: o.data.otpRequestId, phone, otp: o.data.demoOtp, deviceId: randomUUID() } });
    expect(right.status === 400, `correct code after lock gave ${right.status}`);
    const msg = right.error.fields?.otp ?? right.error.message;
    expect(/too many|new code/i.test(msg), `message "${msg}"`);
    return `5th wrong: "${lastMsg}"; correct code afterwards refused: "${msg}"`;
  });

  await test('T29a', 'OTP resend sooner than 30 s → 429', async () => {
    const phone = '9000000005';
    await api('POST', '/auth/citizen/otp', { body: { phone, lang: 'en' } });
    const r = await api('POST', '/auth/citizen/otp', { body: { phone, lang: 'en' } });
    expect(r.status === 429 && r.error.code === 'RATE_LIMIT' && r.error.retryAfterSec > 0, `gave ${r.status}`);
    return `429 RATE_LIMIT, retryAfterSec ${r.error.retryAfterSec}, Retry-After header ${r.headers.get('retry-after')}`;
  });

  await test('T30', 'Guest SOS: source citizen_guest; other village refused', async () => {
    const dev = randomUUID();
    const g = await api('POST', '/auth/guest', { body: { deviceId: dev, villageId: SEED.villageA, lang: 'or' } });
    expect(g.status === 200, `guest ${g.status}`);
    const cid = randomUUID();
    const s = await api('POST', '/sync', { token: g.data.token, device: dev, body: { deviceId: dev, items: [sosItem(cid)] } });
    expect(s.data.results[0].status === 'accepted', `sync ${JSON.stringify(s.data.results[0])}`);
    const list = await api('GET', `/sos?jurisdictionId=${SEED.district}`, { token: await staff('deocop@demo') });
    const row = list.data.find((x) => x.id === s.data.results[0].serverId);
    expect(row.source === 'citizen_guest' && row.callbackPhone === null, `row source ${row.source}`);
    const other = await api('POST', '/sos', { token: g.data.token, device: dev, body: sosPayload(randomUUID(), SEED.villageB) });
    expect(other.status === 403, `other village gave ${other.status}`);
    const mine = await api('GET', '/sos/mine', { token: g.data.token, device: dev });
    expect(mine.data.length === 1, `guest mySos has ${mine.data.length}`);
    return 'source citizen_guest, no call-back number; other village 403; guest sees only its own SOS';
  });

  await test('T31', 'Assisted sign-up → later OTP login gets that profile', async () => {
    const phone = '9123456780';
    const vol = await staff('volunteer@demo');
    const a = await api('POST', '/citizen/assisted', { token: vol, body: { phone, name: 'Assisted Resident', villageId: SEED.villageA, lang: 'or', profile: { ...vul, disability: true, fisherfolk: false, farmer: true } } });
    expect(a.status === 200 && a.data.createdVia === 'assisted', `assisted ${a.status}`);
    const dup = await api('POST', '/citizen/assisted', { token: vol, body: { phone, name: 'Again', villageId: SEED.villageA, lang: 'or', profile: { ...vul, fisherfolk: false, farmer: false } } });
    expect(dup.status === 409, `duplicate gave ${dup.status}`);
    const c = await otpLogin(phone);
    expect(c.isNew === false && c.citizen.createdVia === 'assisted' && c.citizen.name === 'Assisted Resident' && c.citizen.profile.disability === true, `login ${JSON.stringify(c.citizen)}`);
    return 'created by volunteer; same number again 409; OTP login → isNew false, createdVia assisted, profile kept';
  });

  await test('T32', '/sync permission: citizen task.update rejected, SOS in same batch accepted', async () => {
    const sosCid = randomUUID(), taskCid = randomUUID();
    const s = await api('POST', '/sync', {
      token: ctx.cit.token, device: ctx.cit.device,
      body: { deviceId: ctx.cit.device, items: [{ clientId: taskCid, kind: 'task.update', createdAt: Date.now(), payload: { taskId: ctx.taskId, to: 'escalated' } }, sosItem(sosCid)] },
    });
    expect(s.status === 200, `sync ${s.status}`);
    const byId = Object.fromEntries(s.data.results.map((r) => [r.clientId, r]));
    expect(byId[taskCid].status === 'rejected' && byId[taskCid].error.code === 'FORBIDDEN', `task ${JSON.stringify(byId[taskCid])}`);
    expect(byId[sosCid].status === 'accepted', `sos ${JSON.stringify(byId[sosCid])}`);
    return 'task.update rejected FORBIDDEN, sos.create accepted in the same request';
  });

  await test('T33', 'Expired token: /sync refused as a whole (client keeps items)', async () => {
    const claims = { kind: 'citizen', sub: ctx.cit.citizen.id, deviceId: ctx.cit.device };
    const expired = jwt.sign({ ...claims, exp: Math.floor(Date.now() / 1000) - 3600 }, SECRET, { algorithm: 'HS256' });
    const s = await api('POST', '/sync', { token: expired, device: ctx.cit.device, body: { deviceId: ctx.cit.device, items: [sosItem(randomUUID())] } });
    expect(s.status === 401 && s.error.code === 'AUTH', `gave ${s.status}`);
    return 'token signed with exp 1 h ago (documented shortcut) → 401 AUTH; "401 keeps items pending + asks for login" is tested in web/src/offline/engine.test.ts';
  });

  // ── security extras ──
  await test('S01', 'No token on a staff route → 401', async () => {
    const r = await api('GET', `/dashboard?jurisdictionId=${SEED.district}`);
    expect(r.status === 401 && r.error.code === 'AUTH', `gave ${r.status}`);
    return '401 AUTH';
  });
  await test('S02', 'Garbage / forged token → 401', async () => {
    const r1 = await api('GET', '/alerts', { token: 'not-a-jwt' });
    const forged = jwt.sign({ kind: 'staff', sub: 'usr-collector', role: 'collector', jType: 'district', jId: SEED.district }, 'wrong-secret', { algorithm: 'HS256' });
    const r2 = await api('GET', '/alerts', { token: forged });
    expect(r1.status === 401 && r2.status === 401, `gave ${r1.status}/${r2.status}`);
    return 'garbage 401, token signed with another secret 401';
  });
  await test('S03', 'Citizen token from another phone (X-Device-Id mismatch) → 401', async () => {
    const r = await api('GET', '/citizen/me', { token: ctx.cit.token, device: randomUUID() });
    expect(r.status === 401, `gave ${r.status}`);
    return '401 AUTH';
  });
  await test('S04', 'Field user cannot read a task that is not theirs', async () => {
    const r = await api('GET', `/tasks/${ctx.taskId}`, { token: await staff('shelter@demo') });
    expect(r.status === 404 || r.status === 403, `gave ${r.status}`);
    return `shelter manager reading the volunteer's task → ${r.status} (only one volunteer is seeded, so the other field role is used)`;
  });
  await test('S05', 'SQL-like search input is treated as text', async () => {
    const r = await api('GET', `/geo/villages?q=${encodeURIComponent("' OR 1=1 --")}`);
    expect(r.status === 200 && Array.isArray(r.data) && r.data.length === 0, `gave ${r.status} ${r.data?.length}`);
    const ok = await api('GET', '/geo/villages?q=Arakh');
    expect(ok.data.length === 1, 'normal search broken');
    return 'returns [] (parameterised query); normal search still finds Arakhakuda';
  });
  await test('S06', 'Oversized body (> 64 kB) → 413 envelope, no crash', async () => {
    const big = JSON.stringify({ ...sosPayload(randomUUID()), note: 'x'.repeat(70_000) });
    const r = await api('POST', '/sos', { token: ctx.cit.token, device: ctx.cit.device, body: big });
    expect(r.status === 413 && r.json?.ok === false && r.error.code === 'VALIDATION', `gave ${r.status}`);
    const h = await api('GET', '/health');
    expect(h.status === 200, 'API died');
    return '413 VALIDATION "Request body is too large"; API still healthy';
  });

  // T28 last in this phase: the code requested at the start must now be older than 30 s.
  await test('T28', 'Expired OTP (OTP_TTL_SEC=30)', async () => {
    const wait = 31_000 - (Date.now() - t28At);
    if (wait > 0) await sleep(wait);
    const v = await api('POST', '/auth/citizen/verify', { body: { otpRequestId: t28.data.otpRequestId, phone: t28Phone, otp: t28.data.demoOtp, deviceId: randomUUID() } });
    const msg = v.error?.fields?.otp ?? v.error?.message ?? '';
    expect(v.status === 400 && /expired/i.test(msg), `gave ${v.status} "${msg}"`);
    return `correct code after 31 s → 400 "${msg}"`;
  });

  // ── phase 2: DEMO_MODE=false (and quick resends to reach the 4th request) ──
  await startApi({ DEMO_MODE: 'false', OTP_RESEND_SEC: '0' });
  await test('T35', 'DEMO_MODE=false: no demo OTP, no quick switch', async () => {
    const h = await api('GET', '/health');
    expect(h.data.demoMode === false, 'health demoMode true');
    const o = await api('POST', '/auth/citizen/otp', { body: { phone: '9000000007', lang: 'en' } });
    expect(o.status === 200 && o.data.demoOtp === undefined, `otp ${o.status} demoOtp=${o.data?.demoOtp}`);
    const d = await api('POST', '/auth/demo-switch', { body: { identifier: 'deocop@demo' } });
    expect(d.status === 403, `demo-switch gave ${d.status}`);
    return 'health demoMode false; OTP response has no demoOtp; demo-switch 403';
  });
  await test('T29b', '4th OTP request within 10 min → 429', async () => {
    const phone = '9000000006';
    for (let i = 1; i <= 3; i++) {
      const r = await api('POST', '/auth/citizen/otp', { body: { phone, lang: 'en' } });
      expect(r.status === 200, `request ${i} gave ${r.status}`);
    }
    const fourth = await api('POST', '/auth/citizen/otp', { body: { phone, lang: 'en' } });
    expect(fourth.status === 429 && fourth.error.retryAfterSec > 0, `4th gave ${fourth.status}`);
    return `requests 1–3 ok, 4th → 429 "${fourth.error.message}", retryAfterSec ${fourth.error.retryAfterSec} (resend gap set to 0 s for this run only)`;
  });

  // ── phase 3: per-IP limit on public auth routes ──
  await startApi({ PUBLIC_AUTH_IP_LIMIT: '3' });
  await test('S07', 'Public auth routes are rate-limited per IP', async () => {
    const codes = [];
    for (let i = 0; i < 4; i++) codes.push((await api('POST', '/auth/guest', { body: { deviceId: randomUUID(), villageId: SEED.villageA, lang: 'or' } })).status);
    expect(codes.slice(0, 3).every((c) => c === 200) && codes[3] === 429, `codes ${codes}`);
    return `limit 3 for this run: ${codes.join(', ')}`;
  });
  await stopApi();

  // ── UI-level and manual cases ──
  covered('T07', 'Guidance cache offline', 'checkpoint-ic3.mjs (offline reload renders cached screens) — plus MANUAL: phone online → open Guidance → airplane mode → reload → cards still shown');
  covered('T08', 'Offline app shell', 'checkpoint-ic3.mjs ("offline reload: app still renders") + stale-sw-check.mjs (old worker on the same address)');
  covered('T10', 'SOS offline → Pending Sync', 'checkpoint-ic3.mjs ("My requests shows Pending Sync while offline", "offline reload: still Pending Sync")');
  manual('T34', 'Offline app on the real phone', 'open https://<laptop-ip>:5173 (https:// typed in full, CA installed per docs/PHONE-HTTPS.md) → log in 9000000001 → wait for "✓ Ready to work offline" → airplane mode → SOS → Send → pull to reload → app opens, card Pending Sync → airplane off → Received within ~10 s');

  const fails = results.filter((r) => r.verdict === 'FAIL');
  const tally = results.reduce((m, r) => ({ ...m, [r.verdict]: (m[r.verdict] ?? 0) + 1 }), {});
  console.log(`\n${Object.entries(tally).map(([k, v]) => `${k} ${v}`).join(' · ')}`);
  process.exitCode = fails.length ? 1 : 0;
}

main()
  .catch((e) => { console.error(`\nRunner error: ${e instanceof Error ? e.message : e}`); process.exitCode = 1; })
  .finally(async () => { await stopApi(); cleanup(); if (existsSync(TMP)) rmSync(TMP, { recursive: true, force: true }); });
