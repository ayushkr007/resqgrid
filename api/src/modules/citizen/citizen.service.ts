import { randomInt, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import {
  AuthError, ConflictError, ForbiddenError, RateLimitError, ValidationError,
  type HouseholdProfile, type Lang,
} from '@resqgrid/contracts';
import type { AppContext } from '../../http/register';
import type { CitizenActor, GuestActor, StaffActor } from '../../http/actor';
import { mapCitizen, normalizePhone, type CitizenRow } from '../../db/mappers';
import { isWithin, staffArea, villageExists } from '../../services/jurisdiction';
import { signCitizen, signGuest } from '../../services/tokens';
import { smsSender } from '../../services/sms';
import { writeAudit } from '../../services/audit';

interface OtpRow {
  id: string; phone: string; otp_hash: string; expires_at: number; attempts: number; consumed_at: number | null; created_at: number;
}

const EMPTY_PROFILE: HouseholdProfile = {
  elderly: false, disability: false, pregnant: false, children: false, fisherfolk: false, farmer: false,
};

function waitText(sec: number): string {
  return sec < 60 ? `${sec} seconds` : `${Math.ceil(sec / 60)} minutes`;
}

/**
 * Step 2 of C1. Rules (plan doc section 6): at most OTP_MAX_PER_WINDOW requests per phone per
 * OTP_WINDOW_SEC, a resend no sooner than OTP_RESEND_SEC, a 6-digit code stored only as a hash.
 */
export async function requestOtp(ctx: AppContext, rawPhone: string, _lang: Lang) {
  const { db, cfg } = ctx;
  const phone = normalizePhone(rawPhone);
  const now = Date.now();

  const recent = db.prepare('SELECT created_at FROM otp_requests WHERE phone = ? AND created_at > ? ORDER BY created_at ASC')
    .all(phone, now - cfg.OTP_WINDOW_SEC * 1000) as { created_at: number }[];
  if (recent.length >= cfg.OTP_MAX_PER_WINDOW) {
    const retryAfterSec = Math.max(1, Math.ceil((recent[0]!.created_at + cfg.OTP_WINDOW_SEC * 1000 - now) / 1000));
    throw new RateLimitError(`Too many requests, try again in ${waitText(retryAfterSec)}`, retryAfterSec);
  }
  const last = recent.at(-1);
  if (last && now - last.created_at < cfg.OTP_RESEND_SEC * 1000) {
    const retryAfterSec = Math.max(1, Math.ceil((last.created_at + cfg.OTP_RESEND_SEC * 1000 - now) / 1000));
    throw new RateLimitError(`You can request a new code in ${waitText(retryAfterSec)}`, retryAfterSec);
  }

  const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
  const id = `otp-${randomUUID()}`;
  const expiresAt = now + cfg.OTP_TTL_SEC * 1000;
  db.prepare('INSERT INTO otp_requests (id, phone, otp_hash, expires_at, attempts, created_at) VALUES (?, ?, ?, ?, 0, ?)')
    .run(id, phone, bcrypt.hashSync(code, cfg.BCRYPT_COST), expiresAt, now);

  await smsSender(cfg).sendOtp(phone, code);

  return {
    otpRequestId: id,
    expiresAt,
    resendAfterSec: cfg.OTP_RESEND_SEC,
    ...(cfg.DEMO_MODE ? { demoOtp: code } : {}),
  };
}

/** Step 3 of C1. Checks run in the order the plan lists; every failure is shown under the code field. */
export function verifyOtp(ctx: AppContext, body: { otpRequestId: string; phone: string; otp: string; deviceId: string }) {
  const { db, cfg } = ctx;
  const phone = normalizePhone(body.phone);
  const now = Date.now();
  const fail = (message: string) => new ValidationError(message, { otp: message });

  const row = db.prepare('SELECT * FROM otp_requests WHERE id = ?').get(body.otpRequestId) as OtpRow | undefined;
  if (!row || row.phone !== phone) throw fail('Code not found, request a new one');
  if (row.consumed_at !== null) throw fail('This code was already used, request a new one');
  if (row.expires_at <= now) throw fail('Code expired, request a new one');
  if (row.attempts >= cfg.OTP_MAX_ATTEMPTS) throw fail('Too many wrong tries, request a new code');

  if (!bcrypt.compareSync(body.otp, row.otp_hash)) {
    const attempts = row.attempts + 1;
    db.prepare('UPDATE otp_requests SET attempts = ? WHERE id = ?').run(attempts, row.id);
    const left = cfg.OTP_MAX_ATTEMPTS - attempts;
    throw fail(left > 0 ? `Wrong code, ${left} ${left === 1 ? 'try' : 'tries'} left` : 'Too many wrong tries, request a new code');
  }

  const result = db.transaction(() => {
    // Consume atomically: a second verify racing this one finds consumed_at set.
    const used = db.prepare('UPDATE otp_requests SET consumed_at = ? WHERE id = ? AND consumed_at IS NULL').run(now, row.id);
    if (used.changes === 0) throw fail('This code was already used, request a new one');

    let citizen = db.prepare('SELECT * FROM citizens WHERE phone = ?').get(phone) as CitizenRow | undefined;
    const isNew = !citizen;
    if (!citizen) {
      const id = `cit-${randomUUID()}`;
      db.prepare(`INSERT INTO citizens (id, phone, lang, profile_json, created_via, created_at, last_login_at)
                  VALUES (?, ?, 'or', ?, 'otp', ?, ?)`).run(id, phone, JSON.stringify(EMPTY_PROFILE), now, now);
    } else {
      db.prepare('UPDATE citizens SET last_login_at = ? WHERE id = ?').run(now, citizen.id);
    }
    citizen = db.prepare('SELECT * FROM citizens WHERE phone = ?').get(phone) as CitizenRow;
    const actor: CitizenActor = { kind: 'citizen', sub: citizen.id, deviceId: body.deviceId };
    writeAudit(db, actor, 'citizen.login', 'citizen', citizen.id, undefined, { isNew }, now);
    return { citizen, isNew };
  })();

  const { token, expiresAt } = signCitizen(cfg, result.citizen.id, body.deviceId, now);
  return { token, expiresAt, isNew: result.isNew, citizen: mapCitizen(result.citizen) };
}

/** "Emergency SOS without login": a token tied to this phone and village only. */
export function startGuest(ctx: AppContext, body: { deviceId: string; villageId: string }) {
  if (!villageExists(ctx.db, body.villageId)) throw new ValidationError('Unknown village', { villageId: 'Unknown village' });
  const actor: GuestActor = { kind: 'guest', deviceId: body.deviceId, villageId: body.villageId };
  writeAudit(ctx.db, actor, 'guest.start', 'village', body.villageId);
  return signGuest(ctx.cfg, body.deviceId, body.villageId);
}

function loadCitizen(ctx: AppContext, id: string): CitizenRow {
  const row = ctx.db.prepare('SELECT * FROM citizens WHERE id = ?').get(id) as CitizenRow | undefined;
  if (!row) throw new AuthError('Account not found, please log in again');
  return row;
}

export function getMe(ctx: AppContext, actor: CitizenActor) {
  return mapCitizen(loadCitizen(ctx, actor.sub));
}

export function updateMe(
  ctx: AppContext,
  actor: CitizenActor,
  body: { name?: string; villageId: string; lang: Lang; profile: HouseholdProfile },
) {
  const before = loadCitizen(ctx, actor.sub);
  if (!villageExists(ctx.db, body.villageId)) throw new ValidationError('Unknown village', { villageId: 'Unknown village' });
  ctx.db.transaction(() => {
    ctx.db.prepare('UPDATE citizens SET name = ?, village_id = ?, lang = ?, profile_json = ? WHERE id = ?').run(
      body.name === undefined ? before.name : body.name || null,
      body.villageId,
      body.lang,
      JSON.stringify(body.profile),
      actor.sub,
    );
    writeAudit(ctx.db, actor, 'citizen.update', 'citizen', actor.sub,
      { villageId: before.village_id, lang: before.lang }, { villageId: body.villageId, lang: body.lang });
  })();
  return mapCitizen(loadCitizen(ctx, actor.sub));
}


/**
 * F1 "Register a resident" for someone without a smartphone. The volunteer vouches for the
 * resident; no OTP now, and the resident can log in later with OTP on any phone.
 */
export function assistedSignup(
  ctx: AppContext,
  actor: StaffActor,
  body: { phone: string; name: string; villageId: string; lang: Lang; profile: HouseholdProfile },
) {
  const { db } = ctx;
  if (!villageExists(db, body.villageId)) throw new ValidationError('Unknown village', { villageId: 'Unknown village' });
  if (!isWithin(db, staffArea(actor), { type: 'village', id: body.villageId })) {
    throw new ForbiddenError('You can only register residents of your own village');
  }
  const phone = normalizePhone(body.phone);
  if (db.prepare('SELECT 1 FROM citizens WHERE phone = ?').get(phone)) {
    throw new ConflictError('This number is already registered');
  }
  const now = Date.now();
  const id = `cit-${randomUUID()}`;
  db.transaction(() => {
    db.prepare(`INSERT INTO citizens (id, phone, name, village_id, lang, profile_json, created_via, verified_by_user_id, created_at)
                VALUES (?, ?, ?, ?, ?, ?, 'assisted', ?, ?)`)
      .run(id, phone, body.name, body.villageId, body.lang, JSON.stringify(body.profile), actor.sub, now);
    writeAudit(db, actor, 'citizen.assisted_signup', 'citizen', id, undefined, { villageId: body.villageId }, now);
  })();
  return mapCitizen(loadCitizen(ctx, id));
}
