import type { Router } from 'express';
import { register, type AppContext } from '../../http/register';
import { createRateLimiter } from '../../middleware/rateLimit';
import { demoSwitch, loginStaff } from './auth.service';

export function registerAuthRoutes(router: Router, ctx: AppContext): void {
  const perAccount = createRateLimiter({
    limit: ctx.cfg.LOGIN_LIMIT_PER_MIN,
    windowMs: 60_000,
    message: 'Too many login attempts for this account, try again in a minute',
  });

  register(router, ctx, 'login', ({ body }) => {
    perAccount.hit(body.identifier.trim().toLowerCase());
    return loginStaff(ctx, body.identifier, body.password);
  });

  register(router, ctx, 'demoSwitch', ({ body }) => demoSwitch(ctx, body.identifier));
}
