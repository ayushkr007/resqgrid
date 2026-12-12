// Phase 0 phone check (no dependencies).
//
// - If .certs/server.crt exists (run tools/https-check/make-certs.sh first), the check page is
//   served over HTTPS on port 5173, and a plain-HTTP helper on port 5174 lets the phone download
//   the ResQGrid CA certificate to install once.
// - Otherwise it falls back to plain HTTP on 5173 (works on the laptop via localhost only).
//
// Usage: npm run https-check
import { createServer as createHttp } from 'node:http';
import { createServer as createHttps } from 'node:https';
import { existsSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('.', import.meta.url));
const CERTS = fileURLToPath(new URL('../../.certs/', import.meta.url));
const PORT = Number(process.env.PORT ?? 5173);
const CA_PORT = PORT + 1;
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
};

async function serveCheckPage(req, res) {
  const urlPath = decodeURIComponent(new URL(req.url ?? '/', 'http://x').pathname);
  const rel = urlPath === '/' ? 'index.html' : urlPath.slice(1);
  const file = normalize(join(ROOT, rel));
  if (!file.startsWith(ROOT) || rel.endsWith('.mjs') || rel.endsWith('.sh')) {
    res.writeHead(404).end('Not found');
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
    res.end(body);
  } catch {
    res.writeHead(404).end('Not found');
  }
}

const lanIps = Object.values(networkInterfaces())
  .flat()
  .filter((a) => a && a.family === 'IPv4' && !a.internal)
  .map((a) => a.address);

const haveCerts = existsSync(join(CERTS, 'server.crt')) && existsSync(join(CERTS, 'server.key'));
// HTTP_ONLY=1: plain HTTP on PORT, and the CA certificate is offered at /ca on the SAME port.
// Use this when the network only lets one port through (download the certificate first, then
// restart without HTTP_ONLY for the HTTPS check).
const httpOnly = process.env.HTTP_ONLY === '1';

if (httpOnly && haveCerts) {
  const caCert = readFileSync(join(CERTS, 'resqgrid-ca.crt'));
  createHttp((req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    if (path === '/resqgrid-ca.crt') {
      res.writeHead(200, { 'Content-Type': 'application/x-x509-ca-cert', 'Content-Disposition': 'attachment; filename="resqgrid-ca.crt"' });
      res.end(caCert);
      return;
    }
    if (path === '/ca') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>ResQGrid certificate</title>
<body style="font-family:system-ui,sans-serif;padding:16px;max-width:520px;margin:auto">
<h1 style="font-size:20px">ResQGrid demo certificate</h1>
<p>Install once so this phone trusts the demo laptop's HTTPS. Works only for private Wi-Fi addresses and localhost. Remove after the hackathon.</p>
<p><a href="/resqgrid-ca.crt" style="display:block;padding:14px;background:#0B1530;color:#fff;border-radius:12px;text-align:center;text-decoration:none;font-weight:600">Download certificate</a></p>
<p>Then: Settings → search "CA certificate" → install resqgrid-ca.crt.</p></body>`);
      return;
    }
    serveCheckPage(req, res);
  }).listen(PORT, '0.0.0.0');
  console.log(`\nResQGrid phone check — plain HTTP on port ${PORT} (certificate download mode)\n`);
  for (const ip of lanIps) console.log(`  Phone: http://${ip}:${PORT}/ca   ← download and install the certificate`);
  console.log('\nAfter installing, stop this (Ctrl+C) and run `npm run https-check` for the HTTPS check.\n');
} else if (haveCerts) {
  createHttps({ cert: readFileSync(join(CERTS, 'server.crt')), key: readFileSync(join(CERTS, 'server.key')) }, serveCheckPage)
    .listen(PORT, '0.0.0.0');

  // Plain-HTTP helper: only hands out the public CA certificate (never the keys).
  const caCert = readFileSync(join(CERTS, 'resqgrid-ca.crt'));
  createHttp((req, res) => {
    const path = new URL(req.url ?? '/', 'http://x').pathname;
    if (path === '/resqgrid-ca.crt') {
      res.writeHead(200, { 'Content-Type': 'application/x-x509-ca-cert', 'Content-Disposition': 'attachment; filename="resqgrid-ca.crt"' });
      res.end(caCert);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1">
<title>ResQGrid certificate</title>
<body style="font-family:system-ui,sans-serif;padding:16px;max-width:520px;margin:auto">
<h1 style="font-size:20px">ResQGrid demo certificate</h1>
<p>Install this once so the phone trusts the demo laptop's HTTPS. It only works for private Wi-Fi addresses and localhost, never for real websites. Remove it after the hackathon.</p>
<p><a href="/resqgrid-ca.crt" style="display:block;padding:14px;background:#0B1530;color:#fff;border-radius:12px;text-align:center;text-decoration:none;font-weight:600">Download certificate</a></p>
<p>Then: Settings → Security and privacy → More security settings → Install from device storage → CA certificate → choose resqgrid-ca.crt.</p>
${lanIps.map((ip) => `<p>After installing, open <b>https://${ip}:${PORT}</b> in Chrome.</p>`).join('')}
</body>`);
  }).listen(CA_PORT, '0.0.0.0');

  console.log(`\nResQGrid phone check — HTTPS on port ${PORT}\n`);
  console.log(`  Laptop:            https://localhost:${PORT}`);
  for (const ip of lanIps) {
    console.log(`  Phone (step 1):    http://${ip}:${CA_PORT}   ← install the certificate once`);
    console.log(`  Phone (step 2):    https://${ip}:${PORT}  ← the check page`);
  }
} else {
  createHttp(serveCheckPage).listen(PORT, '0.0.0.0');
  console.log(`\nResQGrid phone check — plain HTTP on port ${PORT} (no certificate yet)\n`);
  console.log(`  Laptop:  http://localhost:${PORT}`);
  for (const ip of lanIps) console.log(`  Phone:   http://${ip}:${PORT}  (not secure — run make-certs.sh for HTTPS)`);
}
console.log('\nSee docs/PHONE-HTTPS.md. Ctrl+C to stop.\n');
