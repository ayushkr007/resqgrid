import type { Router } from 'express';
import { register, type AppContext } from '../../http/register';
import type { CitizenActor, StaffActor } from '../../http/actor';
import { createRateLimiter } from '../../middleware/rateLimit';
import { assistedSignup, getMe, requestOtp, startGuest, updateMe, verifyOtp } from './citizen.service';

export function registerCitizenRoutes(router: Router, ctx: AppContext): void {
  // Abuse guard across the three public routes, per client IP (per-phone OTP limits are in the service).
  const perIp = createRateLimiter({ limit: ctx.cfg.PUBLIC_AUTH_IP_LIMIT, windowMs: ctx.cfg.PUBLIC_AUTH_IP_WINDOW_SEC * 1000 });
  const ip = (req: { ip?: string }) => req.ip ?? 'unknown';

  register(router, ctx, 'citizenOtp', ({ body, req }) => {
    perIp.hit(ip(req));
    return requestOtp(ctx, body.phone, body.lang);
  });
  register(router, ctx, 'citizenVerify', ({ body, req }) => {
    perIp.hit(ip(req));
    return verifyOtp(ctx, body);
  });
  register(router, ctx, 'guest', ({ body, req }) => {
    perIp.hit(ip(req));
    return startGuest(ctx, body);
  });

  // auth: citizen (register() already refused everyone else)
  register(router, ctx, 'citizenMe', ({ actor }) => getMe(ctx, actor as CitizenActor));
  register(router, ctx, 'citizenUpdate', ({ actor, body }) => updateMe(ctx, actor as CitizenActor, body));
  register(router, ctx, 'assistedSignup', ({ actor, body }) => assistedSignup(ctx, actor as StaffActor, body));
}
