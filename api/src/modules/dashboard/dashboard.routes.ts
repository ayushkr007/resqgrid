import type { Router } from 'express';
import { register, type AppContext } from '../../http/register';
import type { StaffActor } from '../../http/actor';
import { getDashboard } from './dashboard.service';

export function registerDashboardRoutes(router: Router, ctx: AppContext): void {
  register(router, ctx, 'dashboard', ({ actor, query }) => getDashboard(ctx, actor as StaffActor, query.jurisdictionId));
}
