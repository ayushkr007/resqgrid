// Exports every Odia string users can see into docs/odia-review.csv for a native-speaker review.
// Open the CSV in Google Sheets or Excel, fill "odia_corrected" (leave blank if the draft is fine),
// add notes, save as CSV, then run tools/qa/import-odia.mjs to apply the i18n corrections.
// Usage: node tools/qa/export-odia.mjs
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const ODIA = /[଀-୿]/;
const rows = [];

// 1. App interface text: every key in en.json / or.json (same keys, checked by a test).
const flat = (o, p = '') => Object.entries(o).flatMap(([k, v]) => (k === '_meta' ? [] : typeof v === 'object' ? flat(v, `${p}${k}.`) : [[`${p}${k}`, v]]));
const en = Object.fromEntries(flat(JSON.parse(readFileSync(join(ROOT, 'web/src/i18n/en.json'), 'utf8'))));
const or = flat(JSON.parse(readFileSync(join(ROOT, 'web/src/i18n/or.json'), 'utf8')));
for (const [key, odia] of or) {
  rows.push({ area: 'App screen text', source: 'web/src/i18n/or.json', key, english: en[key] ?? '', odia_draft: odia, note: '' });
}

// 2. Odia written in code: seed data, task titles, time words, a few labels. Line-level, fixed by a developer.
const CODE_FILES = [
  ['Demo data (villages, alert, guidance, shelter)', 'packages/contracts/fixtures/index.ts'],
  ['Demo data (database seed)', 'api/src/db/seedData.ts'],
  ['Volunteer task titles', 'api/src/modules/tasks/tasks.service.ts'],
  ['Time words ("5 min ago")', 'web/src/lib/format.ts'],
  ['OTP screen', 'web/src/lib/otp.ts'],
  ['Control room triage', 'web/src/surfaces/control/triage.ts'],
  ['Language switch', 'web/src/components/LanguageToggle.tsx'],
  ['Setup screen', 'web/src/surfaces/citizen/C1Setup.tsx'],
];
const literal = /(['"`])((?:\\.|(?!\1).)*?[଀-୿](?:\\.|(?!\1).)*?)\1/g;
for (const [area, file] of CODE_FILES) {
  readFileSync(join(ROOT, file), 'utf8').split('\n').forEach((line, i) => {
    if (!ODIA.test(line)) return;
    for (const m of line.matchAll(literal)) {
      // English context: the nearest Latin-only string literal on the same line, if any.
      const english = [...line.matchAll(/'([A-Za-z][^'଀-୿]{2,})'/g)].map((x) => x[1]).join(' / ');
      rows.push({ area, source: `${file}:${i + 1}`, key: '', english, odia_draft: m[2], note: '' });
    }
  });
}

const csvCell = (v) => `"${String(v).replace(/"/g, '""')}"`;
const header = ['area', 'source', 'key', 'english', 'odia_draft', 'odia_corrected', 'note'];
const csv = [header.join(','), ...rows.map((r) => [r.area, r.source, r.key, r.english, r.odia_draft, '', r.note].map(csvCell).join(','))].join('\r\n');
const out = join(ROOT, 'docs', 'odia-review.csv');
mkdirSync(dirname(out), { recursive: true });
// BOM so Excel opens the file as UTF-8 and shows Odia script correctly.
writeFileSync(out, '﻿' + csv + '\r\n', 'utf8');
const app = rows.filter((r) => r.area === 'App screen text').length;
console.log(`Wrote ${rows.length} rows to docs/odia-review.csv (${app} app screen strings, ${rows.length - app} in code).`);
