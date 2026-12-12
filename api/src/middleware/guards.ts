import type { NextFunction, Request, Response } from 'express';
import { AuthError, ForbiddenError, type RouteDef } from '@resqgrid/contracts';
import type { Actor } from '../http/actor';

/**
 * Enforces a route's `auth` and `roles` from the contracts route table.
 * Not logged in → 401 AUTH. Logged in as the wrong kind of user or role → 403 FORBIDDEN.
 * Ownership and area checks (isWithin, own shelter, own task) happen in the services.
 */
export function assertAccess(actor: Actor, route: Pick<RouteDef, 'auth' | 'roles'>): void {
  if (route.auth === 'public') return;
  if (actor.kind === 'anonymous') throw new AuthError();

  switch (route.auth) {
    case 'device':
      if (actor.kind !== 'citizen' && actor.kind !== 'guest') throw new ForbiddenError('Only the citizen app can do this');
      return;
    case 'citizen':
      if (actor.kind !== 'citizen') throw new ForbiddenError('Log in with your mobile number to do this');
      return;
    case 'staff':
      if (actor.kind !== 'staff') throw new ForbiddenError('Staff only');
      if (route.roles && !route.roles.includes(actor.role)) throw new ForbiddenError('Your role cannot do this');
      return;
    case 'any':
      return;
  }
}

/** Express middleware form of assertAccess. */
export function requireAuth(route: Pick<RouteDef, 'auth' | 'roles'>) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      assertAccess(req.actor, route);
      next();
    } catch (e) {
      next(e);
    }
  };
}
