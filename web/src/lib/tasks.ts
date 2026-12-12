import { TASK_TO, taskTransitions, type SosPriority, type TaskDTO, type TaskStatus, type TaskTo } from '@resqgrid/contracts';

/** The buttons a volunteer may press for a task in this status: only legal moves, never 'assigned'. */
export function nextActions(status: TaskStatus): TaskTo[] {
  return taskTransitions[status].filter((s): s is TaskTo => (TASK_TO as readonly string[]).includes(s));
}

/** The status the volunteer sees: the server's, moved on by any updates still waiting in the outbox. */
export function effectiveStatus(server: TaskStatus, queued: readonly TaskTo[]): TaskStatus {
  return queued.length ? queued[queued.length - 1]! : server;
}

/** Notes: required to resolve; optional for "need more help" and "escalate"; not asked otherwise. */
export function noteRule(to: TaskTo): 'required' | 'optional' | 'none' {
  if (to === 'resolved') return 'required';
  if (to === 'needs_help' || to === 'escalated') return 'optional';
  return 'none';
}

const PRIORITY_RANK: Record<SosPriority, number> = { critical: 0, high: 1, normal: 2, low: 3 };
const isOpen = (s: TaskStatus) => s !== 'resolved';

/** Open tasks first, then by priority, then newest first. */
export function sortTasks(tasks: readonly TaskDTO[]): TaskDTO[] {
  return [...tasks].sort((a, b) =>
    Number(isOpen(b.status)) - Number(isOpen(a.status))
    || PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]
    || b.createdAt - a.createdAt);
}
