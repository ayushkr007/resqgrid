import type { NextFunction, Request, Response } from 'express';
import { AuthError } from '@resqgrid/contracts';
import type { Config } from '../config';
import type { DB } from '../db/connection';
import { verifyToken } from '../services/tokens';

/**
 * Reads the Bearer token (if any) and sets req.actor.
 * - No token → anonymous (routes decide whether that is allowed).
 * - Invalid or expired token → 401 AUTH, even on public routes, so the client knows to log in again.
 * - Citizen and guest tokens only work from the phone they were issued to: X-Device-Id must match.
 * - A citizen or staff token whose account no longer exists (e.g. after a demo reset) → 401, so the
 *   phone keeps its unsent items and asks the user to log in again instead of failing every save.
 */
export function authenticate(cfg: Config, db: DB) {
  const citizenExists = db.prepare('SELECT 1 FROM citizens WHERE id = ?');
  const userExists = db.prepare('SELECT 1 FROM users WHERE id = ?');
  return (req: Request, _res: Response, next: NextFunction): void => {
    req.actor = { kind: 'anonymous' };
    const header = req.headers.authorization;
    if (!header) return next();
    if (!header.startsWith('Bearer ')) return next(new AuthError('Invalid Authorization header'));

    try {
      const claims = verifyToken(cfg, header.slice('Bearer '.length).trim());
      if (claims.kind === 'citizen' || claims.kind === 'guest') {
        const deviceId = req.headers['x-device-id'];
        if (typeof deviceId !== 'string' || deviceId !== claims.deviceId) {
          return next(new AuthError('This login belongs to another device'));
        }
      }
      if (claims.kind === 'citizen' && !citizenExists.get(claims.sub)) {
        return next(new AuthError('Account not found, please log in again'));
      }
      if (claims.kind === 'staff' && !userExists.get(claims.sub)) {
        return next(new AuthError('Account not found, please log in again'));
      }
      req.actor = claims;
      next();
    } catch (e) {
      next(e);
    }
  };
}
