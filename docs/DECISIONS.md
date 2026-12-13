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
| D21 | A1 login redesign | Branded panel on desktop, centred card, password show/hide, "session ended" notice, return to the page that asked for login (if the role allows), demo strip of 5 roles only in DEMO_MODE, the `deocop@demo` hint only in DEMO_MODE. Not copied from the reference: role/jurisdiction picker (comes from the account), OSDMA seal and "Powered by OSDMA", support numbers, dismissible drill banner, notification bell, location, forgot-password helpdesk link, privacy/terms links (none of these exist or are verified) | Same login API and quick-switch logic as before. |
| D22 | One design system for all screens | Master palette: navy #102A43, teal #078F7A, emerald #13A58B, mint #E8F7F3, background #F8FAFC, secondary #64748B, warning #F59E0B, critical #EF4444. Tailwind's `teal` scale is the brand teal and slate-900 is the navy, so the landing page and all 15 screens share one palette. Text and filled buttons use teal-700 (#067A68) and red-600/700, because white on #078F7A (4.0:1) and #EF4444 text (3.8:1) fail WCAG AA. Shared kit in `web/src/components/ui.tsx` (buttons, inputs, Card, PageHeader, IconTile, Skeleton, Loading, EmptyState, eyebrow). Yellow stays only for the SIMULATED DRILL notice; red/amber/green keep their status meanings. Odia text never gets extra letter-spacing (global rule). | Requested 12 Dec 2026 (master prompt). Visual only: no hooks, API calls, routes, translation keys or button texts changed; 46/46 demo checks pass. |
| D23 | Logo | The tornado logo supplied by the team: the round mark (`web/public/brand/mark-256.png`) in headers and as favicon/app icons (PNG 192/512/maskable/apple-touch), the name as text in spaced capitals (`BrandName`), white on the navy sidebar. Full logo and wordmark files in `web/public/brand/`. | 12 Dec 2026. The logo's navy/sky blue sits with the teal palette; switching accents to sky blue is a one-place change if wanted. |
| D24 | Landing "Watch Demo" | Shown as "Try the Live Demo" (opens the staff sign-in with the demo quick switch): there is no demo video yet. Replace with the backup video link once it is recorded. | Avoids a button that promises a video that does not exist. |
| D25 | Control-room layout | Sidebar fixed full height on the left; content fills the width to its right (max 1760 px, no centred column). Dashboard: header band beside the active alert, 5 equal KPI tiles, large map + same-height SOS queue, acknowledgement card with a progress bar (from the existing ack numbers) and a compact scrolling activity timeline. Alerts: configuration left, target-area tree right (district/block/GP badges, foldable levels), guidance and actions full width, history full width below. Timeline & SITREP: villages beside the SITREP builder; village page gives the SITREP the wider column. SITREP laid out as an official report (header, classification, area, reporting period, generated time, summary counts, four numbered sections, end-of-report footer) and still prints on one A4 page. | 13 Dec 2026. Presentation only: same APIs, data, permissions, routes and workflows; demo checks 46/46. |
| D26 | Button system | Three styles product-wide (`btn` in `web/src/components/ui.tsx`): **primary** (teal-700 fill, white semibold, soft shadow), **secondary** (white, slate-300 border, navy text, teal icons), **text** (transparent teal, arrow icons). Plus **danger** = restrained red outline (log out, cancel alert, escalate, needs help) and **sos** = solid red, used only for the emergency SOS buttons. All share height (>= 48 px; `btn.lg` 56 px for big touch actions), radius, icon gap, 2 px teal focus ring, 1 px hover lift (off with reduced motion), pressed state and 50 % disabled. Publish and "Mark resolved" are primary (forward steps, not destructive); the old tinted "accent" maps to secondary. | 13 Dec 2026. Visual only: same handlers, routes and button texts. |
| D27 | Landing hero showcase | The hero shows a laptop with the real DEOC dashboard and a phone with the real citizen home (`web/public/landing/hero-*.jpg`), captured from the running build after real API steps (approve, publish, citizen OTP login, SOS, shelter update); devices, shadows and background are CSS. Replaces the illustrative Odisha map card. To refresh: reset, run the capture script steps again, overwrite the two JPEGs. | 13 Dec 2026. No invented screens or numbers. |
