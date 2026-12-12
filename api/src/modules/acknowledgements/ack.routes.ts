import type { Router } from 'express';
import { register, type AppContext } from '../../http/register';
import type { StaffActor } from '../../http/actor';
import { ackCoverage, createAck } from './ack.service';

export function registerAckRoutes(router: Router, ctx: AppContext): void {
  register(router, ctx, 'createAck', ({ actor, body }) => createAck(ctx, actor, body));
  register(router, ctx, 'ackCoverage', ({ actor, query }) => ackCoverage(ctx, actor as StaffActor, query.alertId, query.jurisdictionId));
}
