import type { Router } from 'express';
import { register, type AppContext } from '../../http/register';
import type { StaffActor } from '../../http/actor';
import { getTask, listVolunteers, myTasks, transitionTask } from './tasks.service';

export function registerTaskRoutes(router: Router, ctx: AppContext): void {
  register(router, ctx, 'listVolunteers', ({ actor, query }) => listVolunteers(ctx, actor as StaffActor, query.villageId));
  // Literal path before /tasks/:id.
  register(router, ctx, 'myTasks', ({ actor }) => myTasks(ctx, actor as StaffActor));
  register(router, ctx, 'getTask', ({ actor, params }) => getTask(ctx, actor as StaffActor, params.id));
  register(router, ctx, 'transitionTask', ({ actor, params, body }) => transitionTask(ctx, actor as StaffActor, params.id, body));
}
