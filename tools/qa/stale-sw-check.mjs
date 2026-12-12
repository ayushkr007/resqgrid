// Regression check for the 'offline dino' bug: an older service worker on the same origin must not block
// the app's worker. Needs a built app (web/dist) and port 5195 free. Run: node tools/qa/stale-sw-check.mjs
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = new URL('../..', import.meta.url).pathname.replace(/\/$/, '');
const PORT = 5195;
const ORIGIN = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const start = (cmd, args, cwd, env = {}) => spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: 'ignore', detached: true });
const stop = (p) => { try { process.kill(-p.pid, 'SIGTERM'); } catch {} };

const CH = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const port = 9600 + Math.floor(Math.random() * 300);
const chrome = spawn(CH, ['--headless=new', `--remote-debugging-port=${port}`, '--disable-gpu', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'rqg-stale-'))}`, 'about:blank'], { stdio: 'ignore' });
let target;
for (let i = 0; i < 50 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch { await sleep(200); } }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map();
ws.addEventListener('message', (e) => { const m = JSON.parse(e.data); if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); } });
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;
const go = async (path, wait) => { await send('Page.navigate', { url: ORIGIN + path }); await sleep(wait); };
const swScript = () => ev(`navigator.serviceWorker.controller ? navigator.serviceWorker.controller.scriptURL : 'none'`);
let fails = 0;
const check = (label, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${label} ${extra}`); if (!ok) fails++; };

// 1. Old check-page worker on this origin
const checkSrv = start('node', ['tools/https-check/serve.mjs'], ROOT, { HTTP_ONLY: '1', PORT: String(PORT) });
await sleep(1500);
await go('/', 3000); await go('/', 2500);
check('old check-page worker controls the origin', (await ev('document.title')).includes('phone check'), `(${await swScript()})`);
stop(checkSrv); await sleep(800);

// 2. Built app on the same origin
const app = start('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], `${ROOT}/web`, { VITE_HTTPS: 'false' });
await sleep(4000);
await go('/setup', 6000);
check('app loads over the old worker', await ev(`document.body.innerText.includes('SIMULATED DRILL')`));
check('app shows "Ready to work offline"', await ev(`/Ready to work offline|ଅଫଲାଇନରେ କାମ/.test(document.body.innerText)`));
const ctrl = await swScript();
check('new app worker now controls the page', !!ctrl && ctrl.endsWith('/sw.js') && (await ev(`caches.keys().then(k => k.some(n => n.startsWith('workbox-precache')))`)), `(${ctrl})`);

// 3. Server gone = offline. Reload must still open the app.
stop(app); await sleep(1500);
await go('/my-requests', 5000);
check('offline reload of /my-requests opens the app (no dino)', await ev(`document.body.innerText.includes('SIMULATED DRILL')`));
await go('/home', 4000);
check('offline navigation to /home opens the app', await ev(`document.body.innerText.includes('SIMULATED DRILL')`));

ws.close(); chrome.kill();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
