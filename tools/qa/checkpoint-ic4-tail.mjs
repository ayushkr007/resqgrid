// IC-4 demo steps 11–12 through the real UI: shelter manager update (F3) → control room sees it (A5)
// → village timeline + SITREP (A6) printed to ONE A4 page. Run after checkpoint-ic2 and checkpoint-ic3 on the
// same fresh seed, against the live app. Run: BASE=http://localhost:5185 OUT=/tmp node tools/qa/checkpoint-ic4-tail.mjs
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.BASE ?? 'http://localhost:5180';
const OUT = process.env.OUT ?? '.';
const CH = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const port = 9800 + Math.floor(Math.random() * 150);
const chrome = spawn(CH, ['--headless=new', `--remote-debugging-port=${port}`, '--disable-gpu', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'rqg-flow-'))}`, 'about:blank'], { stdio: 'ignore' });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch { await sleep(200); } }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); let logs = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') logs.push('EXCEPTION ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') logs.push('console.error ' + m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') logs.push('log ' + m.params.entry.text.slice(0, 200) + ' ' + (m.params.entry.url ?? ''));
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;
await send('Runtime.enable'); await send('Log.enable');

let W = 360, H = 740;
const size = async (w, h) => { W = w; H = h; await send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 2, mobile: w < 800 }); };
const go = async (path, wait = 3500) => { await send('Page.navigate', { url: BASE + path }); await sleep(wait); };
const click = async (text, wait = 2500) => {
  const ok = await ev(`(() => { const els = [...document.querySelectorAll('button, a')]; const el = els.find(b => b.textContent.includes(${JSON.stringify(text)})); if (!el) return false; el.click(); return true; })()`);
  if (!ok) logs.push(`CLICK FAILED: ${text}`);
  await sleep(wait);
};
const type = async (selector, value) => ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false;
  const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);
const shot = async (name) => {
  const dims = await ev('JSON.stringify({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, h: document.documentElement.scrollHeight, path: location.pathname })');
  const d = JSON.parse(dims);
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: Math.min(Math.max(d.h, H), 4000), deviceScaleFactor: 2, mobile: W < 800 });
  await sleep(400);
  const s = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(join(OUT, name), Buffer.from(s.result.data, 'base64'));
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 2, mobile: W < 800 });
  console.log(`${name.padEnd(22)} ${d.path.padEnd(22)} sw=${d.sw} cw=${d.cw} ${d.sw === d.cw ? 'OK' : 'OVERFLOW'}${logs.length ? '\n   ' + logs.join('\n   ') : ''}`);
  logs = [];
};
const has = async (text) => ev(`document.body.innerText.includes(${JSON.stringify(text)})`);
const check = async (label, cond) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${label}`); if (!cond) process.exitCode = 1; };
const kpiAck = async () => ev(`(() => { const m = document.body.innerText.match(/(\\d+) \\/ (\\d+) \\((\\d+)%\\)/); return m ? m[0] : null; })()`);
const staff = async (identifier) => { await go('/control/login', 3000); await click('EN', 800); await click(identifier, 3500); };


// ── Step 11: shelter manager updates occupancy and water (F3) ──
await size(360, 740);
await staff('shelter@demo');
await go('/field/shelter', 4000);
await type('#occ', '180');
const lowClicked = await ev(`(() => {
  const rows = [...document.querySelectorAll('fieldset, [role=radiogroup], div')].filter(el => el.innerText.startsWith('Drinking water'));
  const row = rows.sort((a, b) => a.innerText.length - b.innerText.length)[0];
  const btn = row && [...row.querySelectorAll('button, label, input')].find(b => (b.innerText || b.value || '').trim() === 'Low' || b.getAttribute('aria-label') === 'Low');
  if (!btn) return false; btn.click(); return true; })()`);
await check('F3 water set to Low', lowClicked);
await click('Save and mark verified now', 4000);
await check('F3 saved and verified', await has('Saved. Verified'));
await shot('ic4-f3-saved.png');

// ── Step 11b: control room sees the update (A5) ──
await size(1280, 860);
await staff('deocop@demo');
await go('/control/shelters', 5000);
await check('A5 shows 180 / 400', await has('180 / 400'));
await check('A5 shows Filling', await has('Filling'));
await check('A5 shows water low', await ev(`/Water:\\s*Low/i.test(document.body.innerText)`));
await shot('ic4-a5.png');

// ── Step 12: village timeline + SITREP (A6), printed to one A4 page ──
await go('/control/village/vil-arakhakuda', 5000);
await check('A6 timeline lists the published warning', await ev(`/Warning published/i.test(document.body.innerText)`));
await check('A6 timeline lists the shelter update', await ev(`/180 of 400/.test(document.body.innerText)`));
await click('Generate SITREP', 4000);
for (const h of ['Verified facts', 'Unverified reports', 'Pending', 'Responsible officers']) await check(`SITREP has "${h}"`, await has(h));
await shot('ic4-a6-sitrep.png');
const pdf = await send('Page.printToPDF', { paperWidth: 8.27, paperHeight: 11.69, printBackground: false, preferCSSPageSize: true });
const bytes = Buffer.from(pdf.result.data, 'base64');
writeFileSync(join(OUT, 'ic4-sitrep.pdf'), bytes);
const pages = (bytes.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
await check(`SITREP prints on one A4 page (got ${pages})`, pages === 1);

ws.close(); chrome.kill();
