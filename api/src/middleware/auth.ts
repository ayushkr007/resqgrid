import type { NextFunction, Request, Response } from 'express';
import { AuthError } from '@resqgrid/contracts';
import type { Config } from '../config';
import { verifyToken } from '../services/tokens';

/**
 * Reads the Bearer token (if any) and sets req.actor.
 * - No token → anonymous (routes decide whether that is allowed).
 * - Invalid or expired token → 401 AUTH, even on public routes, so the client knows to log in again.
 * - Citizen and guest tokens only work from the phone they were issued to: X-Device-Id must match.
 */
export function authenticate(cfg: Config) {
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
      req.actor = claims;
      next();
    } catch (e) {
      next(e);
    }
  };
}
