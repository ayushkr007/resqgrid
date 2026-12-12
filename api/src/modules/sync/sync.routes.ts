import type { Router } from 'express';
import { AppError, AuthError, type SyncItem } from '@resqgrid/contracts';
import type { z } from 'zod';
import type { SyncItemResult } from '@resqgrid/contracts';
import { register, type AppContext } from '../../http/register';
import type { Actor } from '../../http/actor';
import { createSos } from '../sos/sos.service';
import { createAck } from '../acknowledgements/ack.service';
import { updateShelter } from '../shelters/shelters.service';
import { transitionTask } from '../tasks/tasks.service';

type Result = z.input<typeof SyncItemResult>;

/**
 * One offline item. Every kind reuses the same service as its HTTP route, so permissions and
 * rules are identical online and offline. Each service runs its own transaction: a bad item
 * never rolls back a good one.
 */
function processItem(ctx: AppContext, actor: Actor, item: SyncItem): Result {
  switch (item.kind) {
    case 'sos.create': {
      const r = createSos(ctx, actor, item.payload, { createdAt: item.createdAt });
      return { clientId: item.clientId, status: r.duplicate ? 'duplicate' : 'accepted', serverId: r.sos.id };
    }
    case 'ack.confirm': {
      const r = createAck(ctx, actor, item.payload);
      return { clientId: item.clientId, status: r.duplicate ? 'duplicate' : 'accepted', serverId: r.id };
    }
    case 'shelter.update': {
      const r = updateShelter(ctx, actor, item.payload);
      return { clientId: item.clientId, status: r.duplicate ? 'duplicate' : 'accepted', serverId: r.updateId };
    }
    case 'task.update': {
      const { taskId, ...change } = item.payload;
      const task = ctx.db.prepare('SELECT status, assignee_user_id FROM tasks WHERE id = ?').get(taskId) as
        { status: string; assignee_user_id: string } | undefined;
      if (!task) return reject(item.clientId, 'NOT_FOUND', 'Task not found');
      if (actor.kind !== 'staff' || actor.sub !== task.assignee_user_id) {
        return reject(item.clientId, 'FORBIDDEN', 'Only the assigned volunteer can update this task');
      }
      // Task updates have no stored clientId: a replay of the same move is recognised by its result.
      if (task.status === change.to) return { clientId: item.clientId, status: 'duplicate', serverId: taskId };
      transitionTask(ctx, actor, taskId, change);
      return { clientId: item.clientId, status: 'accepted', serverId: taskId };
    }
  }
}

function reject(clientId: string, code: string, message: string): Result {
  return { clientId, status: 'rejected', error: { code, message } };
}

export function registerSyncRoutes(router: Router, ctx: AppContext): void {
  register(router, ctx, 'sync', ({ actor, body }) => {
    // A citizen or guest token belongs to one phone: the batch must come from that phone.
    // 401 for the whole request tells the app to keep everything Pending Sync and log in again.
    if ((actor.kind === 'citizen' || actor.kind === 'guest') && body.deviceId !== actor.deviceId) {
      throw new AuthError('This login belongs to another phone, please log in again');
    }
    const results = body.items.map((item): Result => {
      try {
        return processItem(ctx, actor, item);
      } catch (e) {
        if (e instanceof AppError) return reject(item.clientId, e.code, e.message);
        ctx.log.error({ err: e, kind: item.kind }, 'sync item failed');
        return reject(item.clientId, 'SERVER', 'Could not save this item, it will be retried');
      }
    });
    return { results, serverTime: Date.now() };
  });
}
