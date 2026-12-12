// UI audit for every ResQGrid screen (Chrome DevTools Protocol, no dependencies; Node 22+).
//
// For each route × role × language (ଓଡ଼ିଆ / EN) × width (360×740, 1280×860) it records:
//   overflow       page wider than the screen, plus the 3 worst elements sticking out
//   console        console errors / uncaught exceptions (API 4xx the UI handles are listed separately)
//   tap            interactive elements smaller than 44×44 px (inputs: height < 44)
//   names          buttons/links without an accessible name, images without alt, inputs without a label
//   contrast       text below WCAG 4.5:1 (3:1 for large text) against its effective background
//   small          text smaller than 12 px
//   clipped        text cut off by overflow:hidden / ellipsis (Odia glyphs are tall)
//
// Sessions are injected into storage (staff tokens via demo-switch, a guest token), so the audit
// never uses the rate-limited citizen OTP login. It creates a little demo data in the shared DB
// (publishes the seeded alert, one phone-logged SOS assigned to the volunteer, one guest SOS).
//
// Usage:
//   BASE=http://localhost:5194 API=http://localhost:4000/api/v1 OUT=/tmp/audit node tools/qa/ui-audit.mjs
//   ONLY=/control,/home  WIDTHS=360  LANGS=en   (optional filters)
// Exit code 1 when any page has findings (other than listed exceptions).
import { spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.BASE ?? 'http://localhost:5194';
const API = process.env.API ?? 'http://localhost:4000/api/v1';
const OUT = process.env.OUT ?? join(tmpdir(), 'resqgrid-ui-audit');
const ONLY = process.env.ONLY ? process.env.ONLY.split(',') : null;
const WIDTHS = (process.env.WIDTHS ?? '360,1280').split(',').map(Number);
const LANGS = (process.env.LANGS ?? 'or,en').split(',');
const CH = process.env.CHROME ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ── API helpers (setup data and tokens) ─────────────────────────────────────
async function api(method, path, body, token, deviceId) {
  const res = await fetch(API + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(deviceId ? { 'X-Device-Id': deviceId } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, ...json };
}
const staff = {};
for (const [key, id] of [['collector', 'collector@demo'], ['deoc', 'deoc@demo'], ['block', 'block@demo'], ['volunteer', 'volunteer@demo'], ['shelter', 'shelter@demo']]) {
  const r = await api('POST', '/auth/demo-switch', { identifier: id });
  if (!r.ok) throw new Error(`demo-switch ${id} failed: ${JSON.stringify(r)}`);
  staff[key] = r.data;
}
const VILLAGE = 'vil-arakhakuda';
// Publish the seeded alert so citizen screens have content (idempotent).
const alert = await api('GET', '/alerts/alt-cyclone-daya', null, staff.deoc.token);
if (alert.data?.status === 'draft') await api('POST', '/alerts/alt-cyclone-daya/approve', null, staff.collector.token);
if (['draft', 'approved'].includes(alert.data?.status)) await api('POST', '/alerts/alt-cyclone-daya/publish', null, staff.deoc.token);
// Guest session + one guest SOS (shows in My requests).
const guestDevice = crypto.randomUUID();
const guest = (await api('POST', '/auth/guest', { deviceId: guestDevice, villageId: VILLAGE, lang: 'or' })).data;
await api('POST', '/sos', { clientId: crypto.randomUUID(), villageId: VILLAGE, type: 'evacuation', peopleCount: 3, vulnerability: { elderly: true, disability: false, pregnant: false, children: true } }, guest.token, guestDevice);
// A phone-logged SOS assigned to the volunteer (task screen + triage screen), and one left 'received'.
const sosA = (await api('POST', '/sos', { clientId: crypto.randomUUID(), villageId: VILLAGE, type: 'medical', peopleCount: 2, vulnerability: { elderly: true, disability: false, pregnant: false, children: false }, callbackPhone: '9876543210', note: 'Grandmother cannot walk' }, staff.deoc.token)).data;
await api('POST', `/sos/${sosA.id}/verify`, null, staff.deoc.token);
const task = (await api('POST', `/sos/${sosA.id}/assign`, { volunteerUserId: staff.volunteer.user.id }, staff.deoc.token)).data;
const sosB = (await api('POST', '/sos', { clientId: crypto.randomUUID(), villageId: VILLAGE, type: 'trapped', peopleCount: 1, vulnerability: { elderly: false, disability: true, pregnant: false, children: false } }, staff.deoc.token)).data;
console.log(`setup: alert published, task ${task?.id}, sos ${sosA?.id} (assigned) + ${sosB?.id} (received), guest ${guestDevice.slice(0, 8)}…`);

// ── storage per role ────────────────────────────────────────────────────────
const sessionFor = (role, lang) => {
  const s = { token: null, expiresAt: null, actorKind: null, staff: null, citizen: null, villageId: null, lang };
  if (role === 'guest') Object.assign(s, { token: guest.token, expiresAt: guest.expiresAt, actorKind: 'guest', villageId: VILLAGE });
  else if (role !== 'none') Object.assign(s, { token: staff[role].token, expiresAt: staff[role].expiresAt, actorKind: 'staff', staff: staff[role].user });
  return JSON.stringify({ state: s, version: 0 });
};
const otpStep = JSON.stringify({ state: { phone: '9000000002', otpRequestId: 'otp-audit', expiresAt: Date.now() + 4 * 60_000, resendAt: Date.now() + 20_000, demoOtp: '123456' }, version: 0 });

// ── pages ───────────────────────────────────────────────────────────────────
const PAGES = [
  ['none', '/'], ['none', '/about'], ['guest', '/about'],
  ['none', '/control/login'], ['none', '/setup'], ['none', '/setup/phone'], ['none', '/setup/otp', { setup: true }], ['guest', '/setup/village'],
  ['guest', '/home'], ['guest', '/guidance'], ['guest', '/shelters'], ['guest', '/sos'], ['guest', '/my-requests'],
  ['volunteer', '/field'], ['volunteer', `/field/task/${task?.id}`], ['volunteer', '/field/register-resident'], ['volunteer', '/field/sos'],
  ['shelter', '/field'], ['shelter', '/field/shelter'],
  ['deoc', '/control'], ['deoc', '/control/alerts'], ['deoc', '/control/alerts/alt-cyclone-daya'], ['deoc', '/control/sos/new'],
  ['deoc', `/control/sos/${sosA?.id}`], ['deoc', `/control/sos/${sosB?.id}`], ['deoc', '/control/shelters'], ['deoc', '/control/village'],
  ['deoc', `/control/village/${VILLAGE}`],
  ['collector', '/control/alerts/alt-cyclone-daya'], ['collector', `/control/sos/${sosB?.id}`], ['block', '/control'],
  ['none', '/diagnostics.html'],
].filter(([, p]) => !ONLY || ONLY.some((o) => p === o || p.startsWith(o + '/')));

// ── in-page audit (runs inside the page) ────────────────────────────────────
const AUDIT = String.raw`(() => {
  const vw = document.documentElement.clientWidth;
  const out = { overflow: null, wide: [], tap: [], names: [], contrast: [], small: [], clipped: [] };
  const sel = (el) => {
    if (!el || el === document.body) return 'body';
    let s = el.tagName.toLowerCase();
    if (el.id) return s + '#' + el.id;
    const cls = (el.getAttribute('class') || '').split(/\s+/).filter(Boolean).slice(0, 3).join('.');
    if (cls) s += '.' + cls;
    const p = el.parentElement; return (p && p !== document.body ? sel(p).split(' > ').slice(-1)[0] + ' > ' : '') + s;
  };
  const visible = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1;
  };
  const txt = (el) => (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 50);
  // overflow
  const sw = document.documentElement.scrollWidth;
  if (sw > vw + 1) out.overflow = sw - vw;
  const scrollAncestor = (el) => { for (let p = el.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'auto' || o === 'scroll' || o === 'hidden') return true; } return false; };
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el) || el.closest('.leaflet-container')) continue;
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1 && !scrollAncestor(el)) out.wide.push({ sel: sel(el), by: Math.round(r.right - vw) });
  }
  out.wide = out.wide.sort((a, b) => b.by - a.by).slice(0, 3);
  // tap targets
  for (const el of document.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [role=button]')) {
    if (!visible(el) || el.closest('.leaflet-control-attribution')) continue;
    const r = el.getBoundingClientRect();
    const t = (el.getAttribute('type') || '').toLowerCase();
    let w = r.width, h = r.height;
    if (t === 'checkbox' || t === 'radio') { const l = el.closest('label') || (el.id && document.querySelector('label[for="' + el.id + '"]')); if (l) { const lr = l.getBoundingClientRect(); w = Math.max(w, lr.width); h = Math.max(h, lr.height); } }
    const isInput = /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) && t !== 'checkbox' && t !== 'radio';
    const inlineLink = el.tagName === 'A' && getComputedStyle(el).display === 'inline' && el.closest('p, li');
    const bad = isInput ? h < 44 - 0.5 : (w < 44 - 0.5 || h < 44 - 0.5);
    if (bad) out.tap.push({ sel: sel(el), text: txt(el) || el.getAttribute('aria-label') || '', size: Math.round(w) + 'x' + Math.round(h), inlineLink: !!inlineLink, leaflet: !!el.closest('.leaflet-container') });
  }
  // accessible names
  const labelledBy = (el) => (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)).filter(Boolean).map(txt).join(' ').trim();
  for (const el of document.querySelectorAll('button, a[href], [role=button]')) {
    if (!visible(el)) continue;
    const name = txt(el) || el.getAttribute('aria-label') || labelledBy(el) || el.getAttribute('title') || [...el.querySelectorAll('img[alt]')].map((i) => i.alt).join('');
    if (!name) out.names.push({ kind: 'control-no-name', sel: sel(el) });
  }
  for (const el of document.querySelectorAll('img')) if (visible(el) && !el.hasAttribute('alt') && !el.closest('.leaflet-container')) out.names.push({ kind: 'img-no-alt', sel: sel(el), src: el.getAttribute('src') });
  for (const el of document.querySelectorAll('svg[role=img]')) if (!el.getAttribute('aria-label') && !labelledBy(el)) out.names.push({ kind: 'svg-img-no-label', sel: sel(el) });
  for (const el of document.querySelectorAll('input:not([type=hidden]), select, textarea')) {
    if (!visible(el) && !el.closest('label')) continue;
    const ok = el.getAttribute('aria-label') || labelledBy(el) || el.closest('label') || (el.id && document.querySelector('label[for="' + el.id + '"]'));
    if (!ok) out.names.push({ kind: 'input-no-label', sel: sel(el), type: el.getAttribute('type') || el.tagName.toLowerCase() });
  }
  // contrast + small text + clipped
  const rgba = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = ({ r, g, b }) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const blend = (fg, bg) => ({ r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a), a: 1 });
  const effectiveBg = (el) => {
    const layers = [];
    for (let p = el; p; p = p.parentElement) {
      const cs = getComputedStyle(p);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') return null; // over an image/gradient: skip
      const c = rgba(cs.backgroundColor);
      if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; }
    }
    let bg = { r: 255, g: 255, b: 255, a: 1 };
    for (const l of layers.reverse()) bg = blend(l, bg);
    return bg;
  };
  const seen = new Set();
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, { acceptNode: (n) => n.textContent.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement; if (!el || seen.has(el)) continue; seen.add(el);
    if (!visible(el) || el.closest('.leaflet-container, script, style, noscript')) continue;
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (r.width <= 1 || cs.clip === 'rect(0px, 0px, 0px, 0px)' || cs.clipPath === 'inset(50%)') continue; // sr-only
    const size = parseFloat(cs.fontSize), bold = Number(cs.fontWeight) >= 700;
    if (size < 12 - 0.01) out.small.push({ sel: sel(el), text: n.textContent.trim().slice(0, 40), px: size });
    const fg = rgba(cs.color), bg = effectiveBg(el);
    if (fg && bg) {
      const f = blend(fg, bg), L1 = lum(f), L2 = lum(bg);
      const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      const large = size >= 24 || (bold && size >= 18.66);
      const need = large ? 3 : 4.5;
      if (ratio < need - 0.01 && !el.closest('[disabled], [aria-disabled=true]') && !(el.closest('input, textarea') )) out.contrast.push({ sel: sel(el), text: n.textContent.trim().slice(0, 40), ratio: Math.round(ratio * 100) / 100, need, fg: cs.color, bg: 'rgb(' + [bg.r, bg.g, bg.b].map(Math.round).join(',') + ')' });
    }
    // clipped text: overflow hidden + content larger than box, or an ellipsis that actually truncates
    for (const box of [el, el.parentElement]) {
      if (!box) continue;
      const bs = getComputedStyle(box);
      const hidden = /hidden|clip/.test(bs.overflowY) || /hidden|clip/.test(bs.overflow);
      if (hidden && box.scrollHeight > box.clientHeight + 2 && box.clientHeight > 0) { out.clipped.push({ sel: sel(box), how: 'height', text: txt(box), over: box.scrollHeight - box.clientHeight }); break; }
      if (bs.textOverflow === 'ellipsis' && box.scrollWidth > box.clientWidth + 1) { out.clipped.push({ sel: sel(box), how: 'ellipsis', text: txt(box) }); break; }
    }
  }
  const dedupe = (arr) => { const m = new Map(); for (const x of arr) m.set(JSON.stringify([x.sel, x.text, x.kind]), x); return [...m.values()]; };
  for (const k of ['tap', 'names', 'contrast', 'small', 'clipped']) out[k] = dedupe(out[k]);
  out.path = location.pathname; out.title = document.title;
  return JSON.stringify(out);
})()`;

// ── Chrome ──────────────────────────────────────────────────────────────────
const port = 9400 + Math.floor(Math.random() * 400);
const chrome = spawn(CH, ['--headless=new', `--remote-debugging-port=${port}`, '--disable-gpu', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'rqg-audit-'))}`, 'about:blank'], { stdio: 'ignore' });
let target;
for (let i = 0; i < 50 && !target; i++) { try { target = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page'); } catch { await sleep(200); } }
const ws = new WebSocket(target.webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r));
let id = 0; const pend = new Map(); let consoleErrs = []; let apiErrs = [];
ws.addEventListener('message', (e) => {
  const m = JSON.parse(e.data);
  if (m.id && pend.has(m.id)) { pend.get(m.id)(m); pend.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') consoleErrs.push('EXCEPTION ' + (m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text).slice(0, 200));
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') consoleErrs.push('console.error ' + m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 200));
  if (m.method === 'Network.responseReceived' && m.params.response.status >= 400) {
    const u = new URL(m.params.response.url);
    (u.pathname.startsWith('/api/') ? apiErrs : consoleErrs).push(`${m.params.response.status} ${u.pathname}`);
  }
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error' && !/status of 4\d\d/.test(m.params.entry.text)) consoleErrs.push('log ' + m.params.entry.text.slice(0, 160));
});
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expr) => (await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })).result?.result?.value;
await send('Runtime.enable'); await send('Log.enable'); await send('Network.enable');

// Self-test: plant known problems on a page and make sure every detector catches them.
{
  await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 740, deviceScaleFactor: 1, mobile: true });
  await send('Page.navigate', { url: BASE + '/diagnostics.html' }); await sleep(800);
  await ev(`(() => { const d = document.createElement('div'); d.id = 'audit-selftest'; d.innerHTML =
    '<p style="color:#bbbbbb;background:#ffffff;font-size:16px">low contrast</p>' +
    '<p style="font-size:10px;color:#000">tiny text</p>' +
    '<button style="width:20px;height:20px"></button>' +
    '<div style="height:10px;overflow:hidden;font-size:16px">clipped tall text line</div>' +
    '<div style="width:600px;height:5px"></div>'; document.body.appendChild(d); })()`);
  const st = JSON.parse(await ev(AUDIT));
  const ok = { contrast: st.contrast.some((c) => c.text === 'low contrast'), small: st.small.some((c) => c.text === 'tiny text'),
    tap: st.tap.length > 0, names: st.names.some((n) => n.kind === 'control-no-name'), clipped: st.clipped.length > 0, overflow: !!st.overflow };
  console.log('self-test', JSON.stringify(ok));
  if (Object.values(ok).some((v) => !v)) { console.error('SELF-TEST FAILED: a detector does not work'); process.exit(2); }
}

const results = [];
for (const width of WIDTHS) {
  const height = width < 800 ? 740 : 860;
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 800 });
  for (const lang of LANGS) {
    for (const [role, path, opts = {}] of PAGES) {
      // prime storage on the origin, then load the page
      await send('Page.navigate', { url: BASE + '/diagnostics.html' }); await sleep(500);
      await ev(`(() => { localStorage.clear(); sessionStorage.clear();
        localStorage.setItem('resqgrid-device-id', ${JSON.stringify(role === 'guest' ? guestDevice : crypto.randomUUID())});
        localStorage.setItem('resqgrid-lang', ${JSON.stringify(lang)});
        localStorage.setItem('resqgrid-session', ${JSON.stringify(sessionFor(role, lang))});
        ${opts.setup ? `sessionStorage.setItem('resqgrid-setup', ${JSON.stringify(otpStep)});` : ''} })()`);
      consoleErrs = []; apiErrs = [];
      await send('Page.navigate', { url: BASE + path }); await sleep(path.startsWith('/control') ? 4500 : 3500);
      const r = JSON.parse(await ev(AUDIT));
      r.role = role; r.lang = lang; r.width = width; r.requested = path; r.console = [...new Set(consoleErrs)]; r.api = [...new Set(apiErrs)];
      const counts = { overflow: r.overflow ? 1 : 0, wide: r.wide.length, console: r.console.length, tap: r.tap.filter((t) => !t.inlineLink && !t.leaflet).length, names: r.names.length, contrast: r.contrast.length, small: r.small.length, clipped: r.clipped.length };
      r.counts = counts;
      const total = Object.values(counts).reduce((a, b) => a + b, 0);
      const name = `${width}-${lang}-${role}-${path.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'root'}`;
      if (total || process.env.SHOTALL) {
        const dims = JSON.parse(await ev('JSON.stringify({h: document.documentElement.scrollHeight})'));
        await send('Emulation.setDeviceMetricsOverride', { width, height: Math.min(Math.max(dims.h, height), 3200), deviceScaleFactor: 1, mobile: width < 800 });
        await sleep(300);
        const s = await send('Page.captureScreenshot', { format: 'png' });
        writeFileSync(join(OUT, name + '.png'), Buffer.from(s.result.data, 'base64'));
        await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 800 });
      }
      results.push(r);
      const brief = Object.entries(counts).filter(([, v]) => v).map(([k, v]) => `${k}:${v}`).join(' ');
      console.log(`${String(width).padEnd(5)}${lang} ${role.padEnd(10)}${path.padEnd(42)}${r.path !== path ? '→' + r.path.padEnd(18) : ''.padEnd(19)}${brief || 'clean'}`);
    }
  }
}
writeFileSync(join(OUT, 'report.json'), JSON.stringify(results, null, 2));
const sum = { pages: results.length };
for (const k of ['overflow', 'wide', 'console', 'tap', 'names', 'contrast', 'small', 'clipped']) sum[k] = results.reduce((a, r) => a + r.counts[k], 0);
console.log('\nTOTALS', JSON.stringify(sum));
console.log('report:', join(OUT, 'report.json'));
ws.close(); chrome.kill();
process.exit(Object.entries(sum).some(([k, v]) => k !== 'pages' && v > 0) ? 1 : 0);
