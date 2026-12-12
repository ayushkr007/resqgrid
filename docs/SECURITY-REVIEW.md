# Security review — Phase 6 (12 Dec 2026)

Scope: the code in this repository (api/, web/, packages/contracts) as a hackathon prototype running a SIMULATED drill. Not a penetration test.

## Fixed in this review

| Issue | Risk | Fix | Proof |
| --- | --- | --- | --- |
| Request logs contained full login tokens (`Authorization: Bearer …`) and device ids | Anyone who can read server logs could copy a token and act as that officer or citizen until it expires | Logger masks `authorization`, `x-device-id`, `cookie` and `set-cookie` as `[redacted]` (`api/src/app.ts`, `LOG_REDACT_PATHS`) | `api/test/logging.test.ts`; checked on the running API: token and device id no longer appear in the log |
| Stale API file-watchers piled up during development (11 at once) and raced for port 4000 on every code change | The served API could be an older build than the code; restarts silently failed | All stopped; one API runs. Teams: stop the API with Ctrl+C in its terminal, not by killing the port | One watcher running after cleanup |

## Checked and fine

| Area | What was checked | Result |
| --- | --- | --- |
| Secrets in git | Tracked files and full history for `.env`, keys, certificates, databases, `sk-ant-` keys, private keys, long JWT secrets | None found. `.env`, `.certs/`, `api/data/` are git-ignored |
| SQL injection | Every SQL statement built from a template string | All values use `?` placeholders; the only interpolations are placeholder lists and table names from fixed maps |
| XSS | `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function` in the web app | None; React escapes all text |
| Tokens | JWT verification | Signature and expiry checked, algorithm pinned to HS256; citizen and guest tokens bound to the device id; claims parsed with the contract schema |
| Passwords and OTP | Storage | bcrypt hashes only; OTP code never stored in clear, single use, 5 min, 5 tries, 3 requests per phone per 10 min, 30 s resend, per-IP limits on public login routes |
| Demo-only features | On-screen OTP and staff quick switch | Only when `DEMO_MODE=true` (tests cover both states) |
| Errors | What a failing request returns | Server errors return a generic message; no stack traces or internals; bad JSON returns a clean validation error |
| Request size | Body limit | 64 kB JSON limit |
| Permissions | Role and area checks on every route; per-item checks in `/sync` | Covered by backend tests (roles, area, ownership, device binding) |
| Dependencies | `npm audit --omit=dev` | 0 production vulnerabilities |
| AI drafting | Key handling | Key only from `api/.env` (git-ignored); never logged; AI output stored as unreviewed and blocked from approval until a person reviews it |

## Known limits (accepted for the hackathon, fix before any pilot)

- Tokens are kept in the browser's localStorage so the app works offline (decision D6). An XSS bug would expose them; none is known.
- Rate limits for login are in memory and reset when the API restarts.
- No HTTPS between phone and laptop except through the local certificate; a pilot needs a real certificate and a reverse proxy that adds security headers (HSTS, nosniff, CSP).
- `DEMO_MODE` must be `false`, demo accounts removed, and a strong `JWT_SECRET` set for any real use.
- The local certificate authority in `.certs/` must never be shared, and must be removed from demo phones after the hackathon.
