# ResQGrid v1

Offline-first cyclone preparedness and community response PWA for coastal Odisha.
Built by **The Mavericks** (ITER) for **Innovate Odisha 3.0 — Toofan-Ready Odisha**.

One installable app with three surfaces:

| Surface | Who | Device | Login |
| --- | --- | --- | --- |
| Citizen | Residents, fisherfolk, farmers, families | Own phone | Mobile number + OTP, or guest SOS without login |
| Field | Volunteer / VDMC, shelter manager | Phone | Staff account |
| Control room | DEOC / Block officer, DEO | Laptop | Staff account |

Stack (slide 7, unchanged): React + Vite, Tailwind CSS, Node.js + Express, SQLite, PWA + Service Workers, IndexedDB, Leaflet.

> **Status:** Phases 0–7 done (13 Dec 2026): 326 automated tests, test matrix PASS 40 / 0 FAIL, demo checks 46/46, UI audit 0 issues, offline SOS checked on a real phone. Public landing page at `/` (visitors) and `/about`; one design system and the tornado logo across all 15 screens (docs/DECISIONS.md D20–D24).

## Plans

- Final implementation plan (contracts, schema, routes, roadmap): https://claude.ai/artifact/AJ7fgJXSDhwsvVYXMG5mjF
- Frontend design (all 15 screens): https://claude.ai/artifact/SKRWTABpAezra7BVcph2fp
- Team decisions: [docs/DECISIONS.md](docs/DECISIONS.md)
- Phone HTTPS setup: [docs/PHONE-HTTPS.md](docs/PHONE-HTTPS.md)

## Requirements

- **Node.js 22 or newer** (`node -v`). Node 20 and older are not supported.
- npm 10+, git
- macOS / Linux / Windows. On Windows, run the API and web app in two terminals.
- One Android phone with Chrome for the demo, on the same Wi-Fi as the laptop.

## Setup

```bash
git clone https://github.com/ayushkr007/resqgrid.git
cd resqgrid
cp api/.env.example api/.env       # then set JWT_SECRET (command is inside the file)
cp web/.env.example web/.env
npm install
```

From Phase 1 onward:

```bash
npm run seed       # fresh demo database
npm run dev:api    # terminal 1 → http://localhost:4000/api/v1/health
VITE_HTTPS=false VITE_DEMO_MODE=true npm run dev:web    # terminal 2 → http://localhost:5173/control/login
```

`VITE_HTTPS=false` serves plain http on the laptop (localhost counts as secure, so no certificate warning).
Leave it out when testing on the phone: the app then uses HTTPS from `.certs/` (see docs/PHONE-HTTPS.md).

### Phase 0 phone check

```bash
npm run https-check
```

Open the printed `Phone:` address on the demo phone after following [docs/PHONE-HTTPS.md](docs/PHONE-HTTPS.md). The page must show **"Ready: this phone can run ResQGrid offline"**, and must still open in airplane mode.

## Repository layout

```text
resqgrid/
├─ packages/contracts/   shared enums, Zod DTOs, routes, status machines (Lead)
├─ api/                  Express + SQLite API (Backend)
├─ web/                  React + Vite + Tailwind PWA (Frontend A: citizen + field, Frontend B: control room)
├─ docs/                 decisions and setup guides
└─ tools/https-check/    Phase 0 phone readiness page
```

Full target structure: plan doc section 17.

## Build phases (24 hours)

| Phase | Hours | Goal | Checkpoint |
| --- | --- | --- | --- |
| 0. Kickoff | H0–H1 | Decisions, repo, phone on HTTPS | — |
| 1. Foundation | H1–H3 | Contracts, schema, mocks, app shell | IC-0 |
| 2. Login and alerts | H3–H7 | Staff + citizen login, alert to phone, acknowledgement | IC-1, IC-2 |
| 3. Core SOS loop | H7–H12 | Offline SOS through to Resolved | IC-3 |
| 4. Rest + remaining screens | H12–H17 | All 15 screens live | — |
| 5. P1 features | H17–H19 | AI guidance draft, Odia audio | IC-4, feature freeze |
| 6. Hardening | H19–H21 | Tests T01–T35, Odia review | — |
| 7. Demo and pitch | H21–H24 | Rehearsal, backup video, submission | Submit |

## Team workflow

- `main` is protected by habit: no direct commits after IC-1. Everything goes through a pull request.
- Short-lived branches, one per piece of work:
  `feat/contracts-v1`, `feat/api-auth-geo`, `feat/api-alerts-sos`, `feat/web-shell-citizen`, `feat/web-control-field`, `fix/<what>`.
- Merge order: contracts first, then API and web branches in parallel, integration fixes after each checkpoint.
- **Any change to `packages/contracts` needs one frontend and one backend approval.**
- Messages in the team channel use three types only: `CONTRACT-CHANGE`, `BLOCKED`, `CHECKPOINT`.
- Never commit `.env`, the database file, or real phone numbers.

## Live deployment

- **Website (Vercel):** https://resqgrid-eta.vercel.app — `vercel.json`; `/api/*` is forwarded to the API.
- **API (Render, free plan):** https://resqgrid-api-teu5.onrender.com/api/v1/health — `render.yaml`; demo data is reloaded on every start; sleeps after ~15 min idle (first request then takes 30–60 s).
- **Redeploy the website:** `npx vercel --prod` from the repo root (`.vercelignore` keeps secrets, the API code and `research/` out of the upload). Render redeploys the API on every push to `main`.
- Public demo of a SIMULATED DRILL with demo logins; not for real use.

## Demo day

- **Stage script, recovery steps, backup video:** [docs/DEMO-SCRIPT.md](docs/DEMO-SCRIPT.md)
- **Judges' questions:** [docs/JUDGES-QA.md](docs/JUDGES-QA.md)
- **Deck changes and app screenshots:** [docs/DECK-UPDATES.md](docs/DECK-UPDATES.md), `docs/deck-assets/`

```bash
npm run demo:reset   # fresh demo data + pre-stage check; must end with READY FOR THE DEMO
npm run demo:check   # the check only
```

The reset works while the API is running: it empties the database file in place, so the API sees the fresh data at once.

Phase 6 reports: [TEST-MATRIX](docs/TEST-MATRIX.md) · [SECURITY-REVIEW](docs/SECURITY-REVIEW.md) · [UI-AUDIT](docs/UI-AUDIT.md) · Odia review sheet `docs/odia-review.csv`.

## Demo checks (run before every rehearsal)

With a fresh seed (`npm run seed`), the API on :4000, and the built app served (`cd web && npm run build && VITE_HTTPS=false npx vite preview --port 5185`):

```bash
BASE=http://localhost:5185 OUT=/tmp node tools/qa/checkpoint-ic2.mjs        # steps 1-5: logins, approve/publish, alert, ack
BASE=http://localhost:5185 OUT=/tmp node tools/qa/checkpoint-ic3.mjs        # steps 6-10: offline SOS -> resolved
BASE=http://localhost:5185 OUT=/tmp node tools/qa/checkpoint-ic4-tail.mjs   # steps 11-12: shelter update, SITREP on one page
node tools/qa/stale-sw-check.mjs                                             # offline still works over an old service worker
```

Each prints PASS/FAIL per check and exits 1 on any failure. They change the demo data, so run `npm run demo:reset` afterwards.

## AI guidance draft (optional)

Off by default (`AI_PROVIDER=none`): pre-written guidance is used. To turn it on, put `AI_PROVIDER=anthropic` and `AI_API_KEY=<your key>` in `api/.env` (never commit it), restart the API, then check once with `cd api && npx tsx --env-file-if-exists=.env scripts/ai-smoke.ts`. Drafts use `claude-opus-5-5` with server-side refusal fallback; every AI line must be reviewed by a person before the DEO can approve.

## Demo accounts

| Who | Login | Password / code |
| --- | --- | --- |
| DEO · Puri | `deo@demo` | `demo123` |
| DEOC Operator · Puri | `deocop@demo` | `demo123` |
| Block Officer · Brahmagiri | `block@demo` | `demo123` |
| Volunteer · Arakhakuda | `volunteer@demo` | `demo123` |
| Shelter Manager · Arakhakuda | `shelter@demo` | `demo123` |
| Returning citizen | `9000000001` | OTP shown on screen (demo mode) |
| New citizen (live sign-up) | `9000000002` | OTP shown on screen (demo mode) |

The control-room login page also has a **Demo quick switch** for these accounts. Demo database only; never use these in a real deployment.

## Safety disclaimer

All alerts in ResQGrid v1 are **simulated** and every screen shows a SIMULATED DRILL banner. This is a hackathon prototype. It is not connected to IMD, SEOC, OSDMA or any government system and does not issue official warnings or dispatch response forces. Demo data is fictional.
