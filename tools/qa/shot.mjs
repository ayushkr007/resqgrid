// QA screenshots at real phone widths via Chrome DevTools Protocol (no dependencies; Node 22+).
// Usage: node tools/qa/shot.mjs <url> <out.png> [width=360] [height=740] [waitMs=6000]
//        CLICK="deocop@demo" node tools/qa/shot.mjs …   clicks the first button containing that text, then reports the new path.
//        SCROLL="#offline" scrolls that element to the top first · DPR=1 renders at normal density (for very tall shots).
// Prints scrollWidth vs clientWidth: if sw > cw the page overflows sideways at that width.
// macOS Chrome path below; set CHROME=/path/to/chrome on other systems.
import { spawn } from 'node:child_process';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [url, out, w = '360', h = '740', wait = '6000'] = process.argv.slice(2);
const CH = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const port = 9300 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(join(tmpdir(), 'rqg-chrome-'));
const chrome = spawn(CH, ['--headless=new', `--remote-debugging-port=${port}`, '--ignore-certificate-errors',
  '--disable-gpu', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let target;
for (let i = 0; i < 50 && !target; i++) {
  try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch { await sleep(200); }
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pending = new Map(); const logs = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') logs.push('EXCEPTION ' + m.params.exceptionDetails.exception?.description);
  if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) logs.push(m.params.type + ' ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });

await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: +w, height: +h, deviceScaleFactor: Number(process.env.DPR ?? 2), mobile: true });
await send('Emulation.setTouchEmulationEnabled', { enabled: true });
await send('Page.navigate', { url });
await sleep(+wait); if (process.env.CLICK) { await send("Runtime.evaluate", { expression: `[...document.querySelectorAll("button")].find(b => b.textContent.includes(${JSON.stringify(process.env.CLICK)}))?.click()` }); await sleep(3000); const loc = await send("Runtime.evaluate", { expression: "location.pathname + ' | ' + document.body.innerText.slice(0,160).replace(/\\n/g,' / ')", returnByValue: true }); console.log("after click:", loc.result.result.value); }
if (process.env.SCROLL) { await send('Runtime.evaluate', { expression: `document.documentElement.style.scrollBehavior='auto';document.querySelector(${JSON.stringify(process.env.SCROLL)})?.scrollIntoView()` }); await sleep(2000); }
const dims = await send('Runtime.evaluate', { expression: 'JSON.stringify({sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth})', returnByValue: true });
const shot = await send('Page.captureScreenshot', { format: 'png' });
writeFileSync(out, Buffer.from(shot.result.data, 'base64'));
console.log(out, 'width', w, dims.result.result.value, logs.length ? '\n' + logs.join('\n') : '');
ws.close(); chrome.kill();
