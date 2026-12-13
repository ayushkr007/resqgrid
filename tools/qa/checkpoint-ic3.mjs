// Checkpoint IC-3 through the real UI: offline SOS → Pending Sync → offline reload → sync → verify/assign
// (API) → volunteer F1/F2 accept…resolve → citizen sees Resolved. Needs: seeded DB, API on :4000, and the
// BUILT app in live mode (service worker), e.g. in web/: VITE_API_MODE=live VITE_DEMO_MODE=true npx vite build
// then VITE_HTTPS=false npx vite preview --port 5185. Run: OUT=/tmp node tools/qa/checkpoint-ic3.mjs (exit 1 on FAIL).
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.BASE ?? 'http://localhost:5185';
const API = 'http://localhost:4000/api/v1';
const OUT = process.env.OUT ?? '.';
const CH = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
const check = (label, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ' + extra : ''}`); if (!cond) failures++; };

async function browser(name) {
  const port = 9300 + Math.floor(Math.random() * 600);
  const proc = spawn(CH, ['--headless=new', `--remote-debugging-port=${port}`, '--disable-gpu', `--user-data-dir=${mkdtempSync(join(tmpdir(), `rqg-${name}-`))}`, 'about:blank'], { stdio: 'ignore' });
  let target;
  for (let i = 0; i < 60 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch { await sleep(200); } }
  const conn = await connect(target.webSocketDebuggerUrl);
  await conn.send('Runtime.enable'); await conn.send('Log.enable'); await conn.send('Network.enable');
  const b = {
    name, port, proc, conn, W: 360, H: 740,
    async size(w, h) { b.W = w; b.H = h; await conn.send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: true }); },
    async go(path, wait = 3500) { await conn.send('Page.navigate', { url: BASE + path }); await sleep(wait); },
    ev: (expr) => conn.ev(expr),
    has: (text) => conn.ev(`document.body.innerText.includes(${JSON.stringify(text)})`),
    async click(text, wait = 2000, sel = 'button, a') {
      const ok = await conn.ev(`(() => { const el = [...document.querySelectorAll(${JSON.stringify(sel)})].find(b => b.textContent.includes(${JSON.stringify(text)}) || b.getAttribute('aria-label') === ${JSON.stringify(text)}); if (!el) return false; el.click(); return true; })()`);
      if (!ok) conn.logs.push(`CLICK FAILED: ${text}`);
      await sleep(wait);
      return ok;
    },
    type: (selector, value) => conn.ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false;
      const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`),
    async shot(file) {
      const d = JSON.parse(await conn.ev('JSON.stringify({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, h: document.documentElement.scrollHeight, path: location.pathname })'));
      await conn.send('Emulation.setDeviceMetricsOverride', { width: b.W, height: Math.min(Math.max(d.h, b.H), 4000), deviceScaleFactor: 2, mobile: true });
      await sleep(400);
      const s = await conn.send('Page.captureScreenshot', { format: 'png' });
      writeFileSync(join(OUT, file), Buffer.from(s.result.data, 'base64'));
      await conn.send('Emulation.setDeviceMetricsOverride', { width: b.W, height: b.H, deviceScaleFactor: 2, mobile: true });
      const errs = conn.logs.splice(0);
      console.log(`      shot ${file.padEnd(24)} ${d.path.padEnd(18)} sw=${d.sw} cw=${d.cw} ${d.sw === d.cw ? 'OK' : 'OVERFLOW'}${errs.length ? '\n        ' + errs.join('\n        ') : ''}`);
      if (d.sw !== d.cw) failures++;
      return { ...d, errs };
    },
    /** Offline for the page AND its service worker (CDP emulation is per target). */
    async setOffline(offline) {
      const p = { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 };
      await conn.send('Network.emulateNetworkConditions', p);
      const sws = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((t) => t.type === 'service_worker');
      for (const sw of sws) {
        const c = await connect(sw.webSocketDebuggerUrl);
        await c.send('Network.enable'); await c.send('Network.emulateNetworkConditions', p);
        b.swConns = [...(b.swConns ?? []), c];
      }
      return sws.length;
    },
    close() { proc.kill(); },
  };
  await b.size(360, 740);
  return b;
}

async function connect(url) {
  const ws = new WebSocket(url);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0; const pend = new Map(); const logs = [];
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') logs.push('EXCEPTION ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') logs.push('console.error ' + m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300));
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') logs.push('log ' + m.params.entry.text.slice(0, 160) + ' ' + (m.params.entry.url ?? ''));
  });
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  return { ws, logs, send, ev: async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value };
}

async function api(method, path, token, body) {
  const r = await fetch(API + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return r.json();
}

// ── 1. Citizen logs in (online) ───────────────────────────────────────────────
const cit = await browser('citizen');
await cit.go('/setup', 3000);
await cit.click('English', 1500);
await cit.type('#phone', '9000000001'); await cit.click('Send OTP', 3000);
const code = await cit.ev(`(document.body.innerText.match(/Demo OTP:\\s*(\\d{6})/) ?? [])[1] ?? ''`);
await cit.ev(`(() => { const dt = new DataTransfer(); dt.setData('text', ${JSON.stringify(code)}); document.querySelector('input[autocomplete="one-time-code"]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); })()`);
await sleep(400); await cit.click('Verify and continue', 4500);
check('citizen 9000000001 logged in → /home', (await cit.ev('location.pathname')) === '/home', `(otp ${code})`);
await cit.shot('a01-home.png');

// Service worker must be installed and controlling the page before going offline.
const swReady = await cit.ev(`navigator.serviceWorker.ready.then(() => true).catch(() => false)`);
await cit.go('/sos', 4000); // reload under SW control; caches the village list for SOS offline
const controlled = await cit.ev('!!navigator.serviceWorker.controller');
check('service worker registered and controlling the page', swReady && controlled);
await cit.shot('a02-sos-online.png');

// ── 2. Offline: send a Medical SOS for 2 people ───────────────────────────────
const swTargets = await cit.setOffline(true);
await sleep(800);
check('page reports offline (navigator.onLine false)', (await cit.ev('navigator.onLine')) === false, `(service-worker targets set offline: ${swTargets})`);
await cit.click('Medical', 600);
await cit.click('One more', 600);
await cit.shot('a03-sos-offline-filled.png');
await cit.click('Send SOS', 2500);
check('after Send → /my-requests', (await cit.ev('location.pathname')) === '/my-requests');
check('My requests shows Pending Sync while offline', await cit.has('Pending Sync'));
check('connectivity chip shows "Offline · 1 waiting"', await cit.has('Offline · 1 waiting'));
await cit.shot('a04-requests-pending.png');

// ── 3. Reload while still offline: app shell from the service worker ─────────
await cit.conn.send('Page.reload', { ignoreCache: false });
await sleep(5000);
check('offline reload: app still renders (drill banner)', await cit.has('SIMULATED DRILL'));
check('offline reload: still Pending Sync', await cit.has('Pending Sync'));
await cit.shot('a05-offline-reload.png');

// ── 4. Back online: synced within 10 s ────────────────────────────────────────
await cit.setOffline(false);
let received = false;
for (let i = 0; i < 20 && !received; i++) { await sleep(500); received = (await cit.has('Received')) && !(await cit.has('Pending Sync')); }
check('back online → Received within 10 s', received);
await cit.shot('a06-requests-received.png');

// ── 5. Control room (API): verify + assign to the volunteer ───────────────────
const deoc = (await api('POST', '/auth/login', null, { identifier: 'deocop@demo', password: 'demo123' })).data;
const list = (await api('GET', '/sos?jurisdictionId=dist-puri', deoc.token)).data ?? [];
const sos = list.filter((s) => s.status === 'received' && s.type === 'medical' && s.peopleCount === 2).sort((a, b) => b.receivedAt - a.receivedAt)[0];
check('SOS is in the control-room list (live API)', !!sos, sos ? `(${sos.id}, source ${sos.source}, priority ${sos.priority})` : JSON.stringify(list).slice(0, 200));
const v = await api('POST', `/sos/${sos?.id}/verify`, deoc.token);
const a = await api('POST', `/sos/${sos?.id}/assign`, deoc.token, { volunteerUserId: 'usr-volunteer' });
check('DEOC verifies and assigns to usr-volunteer', v.ok && a.ok, a.ok ? `(task ${a.data.id})` : JSON.stringify(a.error ?? v.error));
const taskId = a.data?.id;

await sleep(6000); // one My-requests poll
check('citizen sees Assigned + volunteer name', (await cit.has('Assigned')) || (await cit.has('Volunteer:')));
await cit.shot('a07-requests-assigned.png');

// ── 6. Volunteer phone: task → accept → on the way → reached → resolve ─────────
const vol = await browser('volunteer');
await vol.go('/control/login', 3000);
await vol.click('EN', 800);
await vol.click('volunteer@demo', 4000);
check('volunteer lands on /field', (await vol.ev('location.pathname')) === '/field');
const hasTask = await vol.ev(`!![...document.querySelectorAll('a[href^="/field/task/"]')].find(a => a.getAttribute('href').endsWith(${JSON.stringify(encodeURIComponent(taskId ?? ''))}))`);
check('F1 shows the assigned task', hasTask);
await vol.shot('a08-field-home.png');
await vol.go(`/field/task/${encodeURIComponent(taskId)}`, 4000);
await vol.shot('a09-task-assigned.png');
for (const [btn, expect] of [['Accept task', 'Accepted'], ['On the way', 'On the way'], ['Reached', 'Reached']]) {
  await vol.click(btn, 3500);
  check(`F2 ${btn} → status ${expect}`, await vol.has(expect));
}
await vol.click('Mark resolved', 800);
await vol.click('Mark resolved', 800, 'button'); // empty note: must be refused
check('resolve without a note is refused', await vol.has('Write what happened before marking it resolved.'));
await vol.type('#note', 'Took 2 people to the cyclone shelter; grandmother seen by health worker.');
await vol.click('Mark resolved', 4000, 'button');
check('F2 resolved', await vol.has('This task is resolved.'));
await vol.shot('a10-task-resolved.png');

// ── 7. Citizen sees Resolved (green) ──────────────────────────────────────────
let resolved = false;
for (let i = 0; i < 16 && !resolved; i++) { await sleep(800); resolved = await cit.has('Help reached you'); }
check('citizen My requests shows Resolved (green)', resolved);
await cit.click('Show progress', 800);
await cit.shot('a11-requests-resolved.png');

cit.close(); vol.close();
console.log(failures === 0 ? '\nALL PASS' : `\n${failures} FAILED`);
process.exit(failures ? 1 : 0);
