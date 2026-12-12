# Test matrix (T01–T35, S01–S07)

Phase 6 hardening check. Most cases run automatically against the public HTTP API. A few UI-only cases are covered by the existing browser checkpoint scripts, and one case needs a real phone.

## How to run

```bash
node tools/qa/test-matrix.mjs          # Node 22+, no extra installs
```

What the runner does:

- It seeds a **temporary** SQLite DB and starts its own API on **port 4300** (set `MATRIX_PORT` to use another port). It never touches the dev servers on :4000, :5173 or :5182, or the dev DB.
- It runs three phases:
  1. `DEMO_MODE=true`: nearly all cases.
  2. Restart with `DEMO_MODE=false`: T35, and T29b with `OTP_RESEND_SEC=0`.
  3. Restart with `PUBLIC_AUTH_IP_LIMIT=3`: S07.
- It prints one line per case: `PASS`, `FAIL`, `COVERED-BY` or `MANUAL`. It exits with code 1 if any case fails.
- It always stops the API process group and deletes the temp DB, including on failure and on Ctrl+C.
- A run takes about 36 s. Most of that is T28 waiting for a real 30 s OTP expiry.

UI cases marked COVERED-BY need the built app on :5185 with a fresh seed. Run them as described in each script's header:

```bash
node tools/qa/checkpoint-ic2.mjs        # login routing per role, SIMULATED banner
node tools/qa/checkpoint-ic3.mjs        # offline SOS queue, retry, sync on reconnect
node tools/qa/checkpoint-ic4-tail.mjs
node tools/qa/stale-sw-check.mjs        # stale service worker / app update
```

## Documented shortcuts

Only two cases edit state directly instead of using the API:

| Case | Shortcut | Why |
|---|---|---|
| T18 | Uses better-sqlite3 to move `shelters.last_verified_at` 3 h back, **in the temp DB only** | Avoids waiting 3 real hours for a shelter to go stale |
| T33 | Signs a token with `exp` 1 h in the past, using the run's own random `JWT_SECRET` | Avoids waiting for a real token to expire |

## Results (last run: 2026-12-12, exit 0)

`PASS 40 · COVERED-BY 3 · MANUAL 1 · FAIL 0`

| ID | Case | Type | Result | Evidence |
|---|---|---|---|---|
| T01 | Login routing for 5 demo accounts | API (+ UI COVERED-BY ic2) | PASS | Each role is scoped to the right area: collector and deoc_officer → Puri, block_officer → Brahmagiri, volunteer and shelter_manager → Arakhakuda. A wrong password returns 401. |
| T02 | Jurisdiction | API | PASS | Block officer: district dashboard 403, own block 200, another village 404. Volunteer: 403. |
| T03 | Alert publish | API | PASS | Publish before approval returns 409. After approval it publishes. activeAlert(vil-arakhakuda) returns alt-cyclone-daya with 4 guidance rows. |
| T04 | SIMULATED guard | API (+ DB unit test, UI ic2) | PASS | Every alert has `demoSimulated: true`. The DB CHECK is tested in `api/test/db.test.ts`. |
| T05 | Citizen acknowledges alert | API | PASS | ackNum goes 0 → 1 |
| T06 | Duplicate acknowledgement | API | PASS | The same clientId and the same device both return `duplicate`. citizenCount stays 1 and ackNum stays 1. |
| T07 | Offline SOS queued | COVERED-BY | — | `checkpoint-ic3.mjs`. See the manual note below. |
| T08 | Sync on reconnect | COVERED-BY | — | `checkpoint-ic3.mjs` and `stale-sw-check.mjs` |
| T09 | SOS submitted | API | PASS | Accepted. mySos shows status `received`. |
| T10 | Retry / backoff in UI | COVERED-BY | — | `checkpoint-ic3.mjs` |
| T11 | SOS reaches the officer queue | API | PASS | source `citizen_app`, priority `critical`, shown in the dashboard queue |
| T12 | SOS idempotency | API | PASS | Re-sync returns `duplicate` with the same serverId. POST /sos returns the same id. Only 1 row exists. |
| T13 | Volunteer task view | API | PASS | myTasks shows "Medical help: 2 people, elderly" (critical) with a call-back number |
| T14 | Status machine guards | API | PASS | Assign before verify returns 409. assigned → resolved returns 409. |
| T15 | Resolve needs a note; timeline | API | PASS | No note → 400. Timeline: received → verified → assigned → in_progress → resolved. |
| T16 | Shelter update | API | PASS | Status filling, 180/400, water low |
| T17 | Occupancy above capacity | API | PASS | Route returns 409 "Occupancy is more than capacity (400)". The sync item is rejected with CONFLICT. |
| T18 | Stale shelter | API (shortcut) | PASS | After the 3 h shift, status is `stale` |
| T19 | Acknowledgement visible to officer | API | PASS | The next GET shows it. **Accepted deviation:** the UI polls every 5 s, not the ≤3 s in v1.0. |
| T20a | ETag unchanged → 304 | API | PASS | A browser-style `If-None-Match` returns 304 |
| T20b | ETag changes on new data | API | PASS | After a new SOS: 200 with a new ETag |
| T21 | Audit timeline | API | PASS | 10 entries: alert.published → ack → sos.received → verified → assigned → resolved → shelter.update |
| T22 | District report | API | PASS | Puri: 4 verified, 0 unverified, 2 pending, 4 officers. An 8-day window returns 400. |
| T23 | Audit actions recorded | API | PASS | sos.resolve, sos.in_progress, sos.assign, sos.verify, sos.create |
| T24 | Stored token survives reload | API | PASS | The same token gives citizenMe 200 |
| T25 | First-time OTP login | API | PASS | 9000000002: isNew true, village null. citizenUpdate sets vil-arakhakuda. |
| T26 | Returning citizen | API | PASS | 9000000001: isNew false, vil-arakhakuda, elderly + fisherfolk, phone masked `+91 90•••••001` |
| T27 | Too many wrong OTPs | API | PASS | "Too many wrong tries, request a new code". The correct code is also refused afterwards. |
| T28 | OTP expiry | API | PASS | The correct code after 31 s returns 400 "Code expired, request a new one" |
| T29a | OTP resend gap | API | PASS | 429 RATE_LIMIT, retryAfterSec 30, `Retry-After: 30` header |
| T29b | OTP window limit | API (phase 2) | PASS | The 4th request returns 429 "Too many requests, try again in 10 minutes", retryAfterSec 600 |
| T30 | Guest SOS | API | PASS | source `citizen_guest`, no call-back number. Another village returns 403. A guest sees only their own SOS. |
| T31 | Volunteer-assisted registration | API | PASS | Created by volunteer. The same number again returns 409. Later OTP login gives isNew false, createdVia `assisted`, and the profile is kept. |
| T32 | Per-item role check in /sync | API | PASS | task.update is rejected FORBIDDEN while sos.create is accepted in the same request |
| T33 | Expired token | API (shortcut) | PASS | Returns 401 AUTH. The behaviour where a 401 keeps queued items pending is tested in `web/src/offline/engine.test.ts`. |
| T34 | Installable PWA on a phone | MANUAL | — | See the steps below |
| T35 | DEMO_MODE=false | API (phase 2) | PASS | health shows demoMode false, no demoOtp, demo-switch returns 403 |
| S01 | No token | API | PASS | 401 AUTH |
| S02 | Forged token | API | PASS | A garbage token returns 401. A token signed with another secret returns 401. |
| S03 | Device token without the matching X-Device-Id | API | PASS | 401 AUTH |
| S04 | Reading another user's task | API | PASS | The shelter manager reading the volunteer's task gets 403 |
| S05 | SQL injection in search | API | PASS | `' OR 1=1 --` returns `[]`. A normal search finds Arakhakuda. |
| S06 | Oversized body | API | PASS | 413 VALIDATION "Request body is too large". The API stays healthy afterwards. |
| S07 | Public auth IP rate limit | API (phase 3) | PASS | With the limit set to 3: 200, 200, 200, 429 |

## Manual steps

### T34: Installable PWA on a phone

1. Follow `docs/PHONE-HTTPS.md` to serve the built app over **https://** on the LAN.
2. On the phone, open the URL and choose "Add to Home Screen" / "Install app".
3. Open the installed app. Check that it shows "✓ Ready to work offline".
4. Turn on airplane mode, close the app and open it again. It should load from cache, and alerts and guidance should still show.

### T07 manual note

`checkpoint-ic3.mjs` drives this in a browser. To show it on a real phone:

1. Turn on airplane mode.
2. Send an SOS. It should appear as queued (pending).
3. Turn airplane mode off. The SOS should sync on its own, and the officer queue should show it within one poll (5 s).

## Notes

- **ETag check (T20a/b):** Node's `fetch()` adds `Cache-Control: no-cache` to any request with a hand-set `If-None-Match`, because the Fetch spec requires it. Express then correctly answers 200 instead of 304. Browsers revalidating from their HTTP cache don't add that header, so the app does get 304s. The runner sends this check over `node:http` so it behaves like a browser. This is not an app bug.
- **S04** uses the shelter manager as the "other user" because the seed has only one volunteer.
- **T29b** sets `OTP_RESEND_SEC=0` in phase 2 only, so the window limit can be reached without waiting 30 s between requests.
- **Bugs found:** none. No files in `api/` or `web/` were changed.
