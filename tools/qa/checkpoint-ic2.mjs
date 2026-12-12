// Checkpoints IC-1 and IC-2 through the real UI (Chrome DevTools Protocol, no dependencies).
// Needs: freshly seeded DB (npm run seed), API on :4000, web in live mode, e.g.
//   VITE_HTTPS=false VITE_DEMO_MODE=true VITE_API_MODE=live npx vite --port 5182 --strictPort   (in web/)
// Run:   BASE=http://localhost:5182 OUT=/tmp node tools/qa/checkpoint-ic2.mjs
// Prints PASS/FAIL per check and exits 1 on any FAIL. Run once per fresh seed.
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

// ── IC-1: staff logins land on the right surface ──
await size(1280, 860);
for (const [id, path] of [['collector@demo','/control'],['deoc@demo','/control'],['block@demo','/control'],['volunteer@demo','/field'],['shelter@demo','/field']]) {
  await staff(id);
  const p = await ev('location.pathname');
  await check(`IC-1 ${id} → ${path} (got ${p})`, p.startsWith(path));
}

// ── IC-2: publish blocked before approval ──
await staff('deoc@demo');
await go('/control/alerts/alt-cyclone-daya', 4000);
await check('IC-2 draft has no Publish button for DEOC', !(await ev(`[...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Publish')`)));
await check('IC-2 UI says approval is needed first', await has("Publishing needs the Collector's approval first."));
await shot('ic-1-refused.png');

await staff('collector@demo');
await go('/control/alerts/alt-cyclone-daya', 4000);
await click('Approve', 2500);
await check('IC-2 Collector approves', await has('Approved. It can now be published.'));

await staff('deoc@demo');
await go('/control/alerts/alt-cyclone-daya', 4000);
await click('Publish', 3000);
await check('IC-2 DEOC publishes after approval', await has('Published to the target villages.'));
await go('/control', 5000);
const before = await kpiAck();
console.log('      dashboard villages acknowledged before:', before);
await shot('ic-2-dashboard-before.png');

// ── IC-1 citizen OTP login (9000000001, returning) ──
await size(360, 740);
await go('/setup', 3000);
await click('English', 1500);
await type('#phone', '9000000001'); await click('Send OTP', 3000);
const code = await ev(`(document.body.innerText.match(/Demo OTP:\\s*(\\d{6})/) ?? [])[1] ?? ''`);
await check(`IC-1 demo OTP shown (${code})`, /^\d{6}$/.test(code));
await ev(`(() => { const dt = new DataTransfer(); dt.setData('text', ${JSON.stringify(code)}); document.querySelector('input[autocomplete="one-time-code"]').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); })()`);
await sleep(300); await click('Verify and continue', 4000);
await check(`IC-1 citizen lands on /home (got ${await ev('location.pathname')})`, (await ev('location.pathname')) === '/home');
await check('IC-2 citizen sees Cyclone Daya alert', await has('Cyclone Daya'));
await shot('ic-3-citizen-home.png');
await click('I have received this', 3000);
await check('IC-2 acknowledgement accepted', await has('Received ✓'));
await shot('ic-4-citizen-acked.png');

// ── IC-2 dashboard moves within one poll ──
await size(1280, 860);
await staff('deoc@demo');
await go('/control', 7000);
const after = await kpiAck();
console.log('      dashboard villages acknowledged after:', after);
await check('IC-2 dashboard acknowledgement count increased', before !== after && after?.startsWith('1 /'));
await shot('ic-5-dashboard-after.png');
ws.close(); chrome.kill();
