import type { Router } from 'express';
import { register, type AppContext } from '../../http/register';
import type { StaffActor } from '../../http/actor';
import {
  approveAlert, cancelAlert, createAlert, draftGuidance, getActiveAlert, getAlert, listAlerts,
  publishAlert, reviewGuidance, updateAlert,
} from './alerts.service';

export function registerAlertRoutes(router: Router, ctx: AppContext): void {
  const staff = (a: unknown) => a as StaffActor; // register() has already enforced auth + roles

  register(router, ctx, 'listAlerts', ({ actor }) => listAlerts(ctx, staff(actor)));
  register(router, ctx, 'createAlert', ({ actor, body }) => createAlert(ctx, staff(actor), body));
  // Literal path before /alerts/:id
  register(router, ctx, 'activeAlert', ({ actor, query }) => getActiveAlert(ctx, actor, query.villageId));
  register(router, ctx, 'getAlert', ({ actor, params }) => getAlert(ctx, staff(actor), params.id));
  register(router, ctx, 'updateAlert', ({ actor, params, body }) => updateAlert(ctx, staff(actor), params.id, body));
  register(router, ctx, 'approveAlert', ({ actor, params }) => approveAlert(ctx, staff(actor), params.id));
  register(router, ctx, 'publishAlert', ({ actor, params }) => publishAlert(ctx, staff(actor), params.id));
  register(router, ctx, 'cancelAlert', ({ actor, params, body }) => cancelAlert(ctx, staff(actor), params.id, body.reason));
  register(router, ctx, 'draftGuidance', ({ actor, params }) => draftGuidance(ctx, staff(actor), params.id));
  register(router, ctx, 'reviewGuidance', ({ actor, params, body }) => reviewGuidance(ctx, staff(actor), params.id, body));
}
