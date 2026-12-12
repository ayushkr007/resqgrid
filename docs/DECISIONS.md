# Team decisions

Decisions are final unless the whole team agrees to change them. Add new ones at the bottom with the date.

| # | Date | Decision | Chosen | Why |
| --- | --- | --- | --- | --- |
| D1 | 2026-12-09 | Tech stack | Exactly slide 7: React + Vite, Tailwind CSS, Node.js + Express, SQLite, PWA + Service Workers, IndexedDB, Leaflet | Matches the pitch. v1 is a PWA; Capacitor/Kotlin/mesh are v2 only. |
| D2 | 2026-12-12 | Helper libraries | Accepted: TypeScript, Zod, better-sqlite3, jsonwebtoken, bcryptjs, cors, pino, Dexie, vite-plugin-pwa, workbox-window, react-router-dom, zustand, i18next, leaflet, tailwindcss/postcss/autoprefixer; dev only: MSW, Vitest, Supertest, Playwright (optional) | All sit inside the slide 7 technologies. Nothing else is added without asking the team. |
| D3 | 2026-12-12 | AI guidance draft (slide 6, step 02) | Live AI draft route as P1, pre-written seeded guidance as fallback. Admin reviews before publish. | Delivers the pitched feature without making the demo depend on it. If the fallback is used on stage, say the drafts were prepared in advance. |
| D4 | 2026-12-12 | Phone HTTPS | Primary: Chrome flag on the demo Android phone (local Wi-Fi). Backup: cloudflared HTTPS tunnel (needs venue internet). | Service Workers, install and GPS need a secure origin. |
| D5 | 2026-12-12 | Repository | Private GitHub repo `resqgrid` | One monorepo: contracts, api, web. |
| D6 | 2026-12-12 | Token storage | localStorage (citizen 30 days, field staff 7 days, control room 12 hours) | Login must survive offline app restarts. Review before any pilot. |
| D7 | 2026-12-10 | Pilot district | Puri district, Brahmagiri block, Arakhakuda village + one more coastal Puri village | **To verify:** QA confirms village names and coordinates on a map before seeding. |
| D8 | 2026-12-10 | Citizen login | Mobile number + 6-digit OTP; guest SOS without login; volunteer-assisted sign-up | See plan doc section 6. |
| D9 | 2026-12-10 | SMS for OTP | Hackathon: OTP shown on screen (`SMS_PROVIDER=demo`). Pilot: MSG91 or a government SMS gateway, after DLT registration. | DLT approval takes days; on-screen OTP keeps the demo reliable. |
| D10 | 2026-12-12 | Node.js version | Node 22 or newer; better-sqlite3 13.x | better-sqlite3 9.x (in the v1.0 plan) fails to build on current Node. 13.2.0 verified on Node 25. |

## Still open

- [ ] Second Puri village name and coordinates (QA owner)
- [ ] AI provider and model for D3 (decide in Phase 5; needs an API key in `api/.env`, never committed)
- [ ] Control-room phone number for the SMS fallback button (`VITE_SMS_FALLBACK_NUMBER`)

## Added in Phase 1 (2026-12-12)

| # | Decision | Chosen | Why |
| --- | --- | --- | --- |
| D11 | Library versions | zod 4, react-router 7 (package `react-router`), i18next 27 instead of zod 3 / react-router-dom 6 / i18next 23 from the v1.0 plan | The older versions have published security advisories; no code depended on them yet. 0 production vulnerabilities after the change. |
| D12 | Alert lifecycle | `draft → approved → published` (plus `cancelled`, `superseded`) | Makes the Collector-approval step visible and enforceable; publish is refused until approved. |
| D13 | Mock vs offline service worker | MSW (mock mode) and the PWA service worker never run together; the offline worker is active only in a production build with `VITE_API_MODE=live` | Both need scope `/` and would replace each other. |

## Added in Phase 5 (2026-12-12)

| # | Decision | Chosen | Why |
| --- | --- | --- | --- |
| D14 | AI provider for the guidance draft | Anthropic SDK (`@anthropic-ai/sdk`), model `claude-opus-5-5`, structured output, server-side refusal fallback (`fallbacks: "default"`), off unless `AI_PROVIDER=anthropic` + key | Delivers slide 6 step 02; a human must review every AI line before approval; pre-written guidance stays the fallback. |
| D15 | Odia audio | Recorded file if `audioUrl` is set, else the phone's own voice for that language, else "No Odia voice on this phone" | No paid text-to-speech service; works offline with recorded files. |
| D16 | Map tile preloading | Cut | Risky and not needed for the demo; markers and lists work offline. |
| D17 | Feature freeze | From IC-4 (12 Dec 2026) | Only crash, contract-parse, demo-flow, copy and CSS fixes after this. |
| D18 | Demo reset | `npm run seed` empties the database file in place instead of deleting it; `npm run demo:reset` / `demo:check` added | A running API kept the deleted file open and went on serving old data after a reset. Found on 12 Dec 2026 before rehearsal. |
| D19 | Citizen logout | Not added (feature freeze). For the live sign-up, use a Chrome Incognito tab on the phone | Shared family phones should stay logged in for offline use. |
| D20 | Public landing page | `/` shows the landing page only when nobody is logged in; any session still opens its own app (an installed phone opens on Home, offline too). Always available at `/about`. English only for now; preview numbers are labelled sample data; the dashboard and phone images are real screens with demo data | Requested after the freeze; added as a separate lazy-loaded chunk so the operational screens are unchanged. |
| D21 | A1 login redesign | Branded panel on desktop, centred card, password show/hide, "session ended" notice, return to the page that asked for login (if the role allows), demo strip of 5 roles only in DEMO_MODE, the `deoc@demo` hint only in DEMO_MODE. Not copied from the reference: role/jurisdiction picker (comes from the account), OSDMA seal and "Powered by OSDMA", support numbers, dismissible drill banner, notification bell, location, forgot-password helpdesk link, privacy/terms links (none of these exist or are verified) | Same login API and quick-switch logic as before. |
