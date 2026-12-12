import jwt from 'jsonwebtoken';
import {
  AuthError, Claims, FIELD_ROLES, type CitizenClaims, type GuestClaims, type Role, type StaffClaims,
  type JurisdictionType,
} from '@resqgrid/contracts';
import type { Config } from '../config';

const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

export interface IssuedToken {
  token: string;
  expiresAt: number;
}

function sign(cfg: Config, claims: Claims, lifetimeMs: number, now: number): IssuedToken {
  const expiresAt = now + lifetimeMs;
  const token = jwt.sign(claims, cfg.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: Math.floor(lifetimeMs / 1000),
  });
  return { token, expiresAt };
}

/** Field roles (volunteer, shelter manager) get a longer token so they stay logged in offline. */
export function staffLifetimeMs(cfg: Config, role: Role): number {
  return (FIELD_ROLES as readonly Role[]).includes(role) ? cfg.FIELD_TOKEN_DAYS * DAY_MS : cfg.CONTROL_TOKEN_HOURS * HOUR_MS;
}

export function signStaff(
  cfg: Config,
  user: { id: string; role: Role; jurisdictionType: JurisdictionType; jurisdictionId: string },
  now = Date.now(),
): IssuedToken {
  const claims: StaffClaims = { kind: 'staff', sub: user.id, role: user.role, jType: user.jurisdictionType, jId: user.jurisdictionId };
  return sign(cfg, claims, staffLifetimeMs(cfg, user.role), now);
}

export function signCitizen(cfg: Config, citizenId: string, deviceId: string, now = Date.now()): IssuedToken {
  const claims: CitizenClaims = { kind: 'citizen', sub: citizenId, deviceId };
  return sign(cfg, claims, cfg.CITIZEN_TOKEN_DAYS * DAY_MS, now);
}

export function signGuest(cfg: Config, deviceId: string, villageId: string, now = Date.now()): IssuedToken {
  const claims: GuestClaims = { kind: 'guest', deviceId, villageId };
  return sign(cfg, claims, cfg.GUEST_TOKEN_DAYS * DAY_MS, now);
}

/** Verifies signature and expiry, then checks the payload is one of the contract claim shapes. */
export function verifyToken(cfg: Config, token: string): Claims {
  let payload: unknown;
  try {
    payload = jwt.verify(token, cfg.JWT_SECRET, { algorithms: ['HS256'] });
  } catch (e) {
    const expired = e instanceof jwt.TokenExpiredError;
    throw new AuthError(expired ? 'Login expired, please log in again' : 'Invalid login token');
  }
  const parsed = Claims.safeParse(payload);
  if (!parsed.success) throw new AuthError('Invalid login token');
  return parsed.data;
}
