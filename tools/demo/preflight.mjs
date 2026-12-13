// Pre-stage check: is everything ready for the live demo?
// Usage:  npm run demo:check            (check only)
//         npm run demo:reset            (reset the demo data, then check)
// Needs:  the API running (npm run dev:api) and the built app on :5173 (cd web && npx vite preview).
// Prints OK / FIX for each item and exits 1 if anything needs fixing.
import { readFileSync, existsSync, statSync, readdirSync } from 'node:fs';
import { request as httpsRequest } from 'node:https';
import { networkInterfaces } from 'node:os';
import { execFileSync } from 'node:child_process';
import { X509Certificate } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const API = process.env.API ?? 'http://localhost:4000/api/v1';
const WEB_PORT = Number(process.env.WEB_PORT ?? 5173);
let failures = 0;
const ok = (msg) => console.log(`  OK   ${msg}`);
const fix = (msg, how) => { failures++; console.log(`  FIX  ${msg}\n         → ${how}`); };

if (process.argv.includes('--reset')) {
  console.log('Resetting demo data …');
  execFileSync('npm', ['run', 'seed'], { cwd: ROOT, stdio: 'ignore' });
  console.log('  done (the running API sees it immediately)\n');
}

console.log('ResQGrid pre-stage check\n');

// 1. Node
const major = Number(process.versions.node.split('.')[0]);
major >= 22 ? ok(`Node ${process.versions.node}`) : fix(`Node ${process.versions.node} is too old`, 'install Node 22 or newer');

// 2. API
async function api(path, opts = {}) {
  const res = await fetch(`${API}${path}`, { ...opts, headers: { 'content-type': 'application/json', ...(opts.headers ?? {}) } });
  return res.json();
}
let token = null;
try {
  const h = await api('/health');
  if (!h.ok || !h.data.dbOk) fix('API health check failed', 'restart the API: npm run dev:api');
  else ok(`API on :4000 (database ${h.data.lastMigration})`);
  h.data?.demoMode ? ok('Demo mode on (on-screen OTP, quick switch)') : fix('Demo mode is off', 'set DEMO_MODE=true in api/.env and restart the API');
  const login = await api('/auth/login', { method: 'POST', body: JSON.stringify({ identifier: 'deocop@demo', password: 'demo123' }) });
  token = login.data?.token ?? null;
  token ? ok('Staff login works (deocop@demo)') : fix('Staff login failed', 'run: npm run demo:reset');
} catch {
  fix('API is not running on :4000', 'start it: npm run dev:api');
}

// 3. Demo data is at the starting point of the script
if (token) {
  const auth = { headers: { authorization: `Bearer ${token}` } };
  const alerts = (await api('/alerts', auth)).data ?? [];
  const daya = alerts.find((a) => a.id === 'alt-cyclone-daya');
  const sos = (await api('/sos?jurisdictionId=dist-puri', auth)).data ?? [];
  const start = daya?.status === 'draft' && alerts.length === 1 && sos.length === 0;
  start
    ? ok('Demo data at the start: Cyclone Daya is a draft, no SOS requests')
    : fix(`Demo data is not at the start (Daya: ${daya?.status ?? 'missing'}, ${alerts.length} alert(s), ${sos.length} SOS)`, 'run: npm run demo:reset');
  const villages = (await api('/geo/villages')).data ?? [];
  const tbc = villages.filter((v) => /TBC/i.test(v.name ?? v.nameEn ?? ''));
  tbc.length ? fix(`Placeholder village name on screen: ${tbc.map((v) => v.name ?? v.nameEn).join(', ')}`, 'confirm the second Puri village (docs/DECISIONS.md D7) and update the seed') : ok('Village names confirmed');
}

// 4. Built app is up to date
const dist = join(ROOT, 'web/dist/index.html');
const newest = (dir) => readdirSync(dir, { withFileTypes: true }).reduce((m, e) => {
  const p = join(dir, e.name);
  return Math.max(m, e.isDirectory() ? newest(p) : statSync(p).mtimeMs);
}, 0);
if (!existsSync(dist)) fix('The app is not built', 'run: npm run build -w web');
else if (newest(join(ROOT, 'web/src')) > statSync(dist).mtimeMs) fix('The built app is older than the code', 'run: npm run build -w web (the phone picks it up on next open)');
else ok('Built app is up to date');

// 5. Certificate: not expiring, and covers this laptop's current Wi-Fi address
const ips = Object.values(networkInterfaces()).flat().filter((a) => a && a.family === 'IPv4' && !a.internal).map((a) => a.address);
const certPath = join(ROOT, '.certs/server.crt');
let ca = null;
if (!existsSync(certPath)) fix('No HTTPS certificate', 'see docs/PHONE-HTTPS.md (bash tools/https-check/make-certs.sh)');
else {
  const cert = new X509Certificate(readFileSync(certPath));
  ca = readFileSync(join(ROOT, '.certs/ca.crt'));
  const days = Math.floor((Date.parse(cert.validTo) - Date.now()) / 86400000);
  days > 1 ? ok(`Certificate valid for ${days} more days`) : fix('Certificate expires within a day', 'bash tools/https-check/make-certs.sh, then reinstall the CA on the phone');
  const covered = ips.filter((ip) => cert.subjectAltName?.includes(`IP Address:${ip}`));
  covered.length ? ok(`Certificate covers this laptop's address ${covered.join(', ')}`) : fix(`Certificate does not cover this laptop's address (${ips.join(', ') || 'no Wi-Fi'})`, 'bash tools/https-check/make-certs.sh, then restart the app on :5173 (the phone keeps its CA)');
}

// 6. App served over HTTPS on :5173, with the API behind it
function get(host, path) {
  return new Promise((resolve) => {
    const req = httpsRequest({ host, port: WEB_PORT, path, ca, servername: host === '127.0.0.1' ? 'localhost' : undefined, timeout: 4000 }, (res) => {
      let body = ''; res.on('data', (c) => (body += c)); res.on('end', () => resolve({ status: res.statusCode, body }));
    });
    req.on('error', (e) => resolve({ status: 0, body: e.message }));
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, body: 'timeout' }); });
    req.end();
  });
}
if (ca) {
  const ip = ips.find(Boolean) ?? '127.0.0.1';
  const page = await get(ip, '/');
  const health = await get(ip, '/api/v1/health');
  if (page.status !== 200) fix(`App not reachable at https://${ip}:${WEB_PORT} (${page.body.slice(0, 60)})`, 'cd web && npx vite preview --port 5173');
  else if (health.status !== 200) fix('App is up but cannot reach the API through it', 'check the API on :4000');
  else ok(`App served over HTTPS at https://${ip}:${WEB_PORT}`);
  console.log(`\n  Phone:   https://${ip}:${WEB_PORT}   (type https:// in full)`);
}
console.log('  Laptop:  http://localhost:5182/control/login   (or the same https address)\n');

console.log(failures ? `${failures} item(s) to fix before going on stage.` : 'READY FOR THE DEMO.');
process.exit(failures ? 1 : 0);
