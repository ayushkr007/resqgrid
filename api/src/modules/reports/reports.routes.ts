import type { Router } from 'express';
import { register, type AppContext } from '../../http/register';
import type { StaffActor } from '../../http/actor';
import { villageTimeline } from './timeline.service';
import { buildSitrep } from './sitrep.service';

export function registerReportRoutes(router: Router, ctx: AppContext): void {
  register(router, ctx, 'villageTimeline', ({ actor, params, query }) =>
    villageTimeline(ctx, actor as StaffActor, params.id, { from: query.from, to: query.to }));

  register(router, ctx, 'sitrep', ({ actor, body }) => buildSitrep(ctx, actor as StaffActor, body));
}
