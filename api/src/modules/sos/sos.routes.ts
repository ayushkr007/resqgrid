import type { Router } from 'express';
import { register, type AppContext } from '../../http/register';
import type { StaffActor } from '../../http/actor';
import { createSos, duplicateSos, escalateSos, getSos, listSos, mySos, verifySos } from './sos.service';
import { assignSos } from '../tasks/tasks.service';

export function registerSosRoutes(router: Router, ctx: AppContext): void {
  register(router, ctx, 'createSos', ({ actor, body }) => createSos(ctx, actor, body).sos);
  register(router, ctx, 'listSos', ({ actor, query }) => listSos(ctx, actor as StaffActor, query.jurisdictionId, query.status));
  // Literal path before /sos/:id.
  register(router, ctx, 'mySos', ({ actor }) => mySos(ctx, actor));
  register(router, ctx, 'getSos', ({ actor, params }) => getSos(ctx, actor as StaffActor, params.id));
  register(router, ctx, 'verifySos', ({ actor, params }) => verifySos(ctx, actor as StaffActor, params.id));
  register(router, ctx, 'duplicateSos', ({ actor, params, body }) => duplicateSos(ctx, actor as StaffActor, params.id, body.duplicateOf));
  register(router, ctx, 'assignSos', ({ actor, params, body }) => assignSos(ctx, actor as StaffActor, params.id, body));
  register(router, ctx, 'escalateSos', ({ actor, params, body }) => escalateSos(ctx, actor as StaffActor, params.id, body));
}
