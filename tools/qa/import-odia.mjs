// Applies a reviewed docs/odia-review.csv back into web/src/i18n/or.json.
// Only rows from web/src/i18n/or.json with a non-empty "odia_corrected" are applied.
// Rows that point at code (file:line) are listed for a developer to change by hand.
// Usage: node tools/qa/import-odia.mjs [path/to/reviewed.csv]   (then run: npm run test -w web)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const file = process.argv[2] ?? join(ROOT, 'docs', 'odia-review.csv');
const text = readFileSync(file, 'utf8').replace(/^﻿/, '');

// Minimal RFC 4180 CSV parser (quoted fields, doubled quotes, CRLF or LF).
function parse(src) {
  const out = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i++; row.push(cell); out.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); out.push(row); }
  return out.filter((r) => r.some((x) => x !== ''));
}

const [header, ...rows] = parse(text);
const col = (name) => header.indexOf(name);
const [iSource, iKey, iFix] = [col('source'), col('key'), col('odia_corrected')];
if (iSource < 0 || iKey < 0 || iFix < 0) throw new Error('CSV must have source, key and odia_corrected columns (export it with export-odia.mjs).');

const orPath = join(ROOT, 'web/src/i18n/or.json');
const or = JSON.parse(readFileSync(orPath, 'utf8'));
const setPath = (obj, key, value) => {
  const parts = key.split('.'); let o = obj;
  for (const p of parts.slice(0, -1)) { if (typeof o[p] !== 'object') return false; o = o[p]; }
  const last = parts.at(-1);
  if (!(last in o)) return false;
  o[last] = value; return true;
};

let applied = 0; const unknown = []; const codeFixes = [];
for (const r of rows) {
  const fix = (r[iFix] ?? '').trim();
  if (!fix) continue;
  if (r[iSource] === 'web/src/i18n/or.json') { if (setPath(or, r[iKey], fix)) applied++; else unknown.push(r[iKey]); }
  else codeFixes.push(`${r[iSource]}  →  ${fix}`);
}
writeFileSync(orPath, JSON.stringify(or, null, 2) + '\n', 'utf8');
console.log(`Applied ${applied} corrections to web/src/i18n/or.json.`);
if (unknown.length) console.log(`Unknown keys (not applied): ${unknown.join(', ')}`);
if (codeFixes.length) console.log(`\nChange these in code by hand:\n  ${codeFixes.join('\n  ')}`);
console.log('\nNext: npm run test -w web  (checks English and Odia still have the same keys)');
