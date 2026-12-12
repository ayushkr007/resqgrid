import type { SosStatus, TaskStatus } from './enums';

/** Allowed SOS status changes. The server rejects anything else; the UI shows only these buttons. */
export const sosTransitions: Record<SosStatus, readonly SosStatus[]> = {
  received: ['verified', 'duplicate', 'resolved'],
  verified: ['assigned', 'escalated'],
  assigned: ['in_progress', 'escalated', 'resolved'],
  in_progress: ['resolved', 'escalated'],
  resolved: [],
  escalated: ['assigned', 'resolved'],
  duplicate: [],
};

/** Allowed task status changes. */
export const taskTransitions: Record<TaskStatus, readonly TaskStatus[]> = {
  assigned: ['accepted', 'escalated'],
  accepted: ['on_the_way', 'escalated'],
  on_the_way: ['reached', 'escalated'],
  reached: ['resolved', 'needs_help', 'escalated'],
  resolved: [],
  needs_help: ['reached', 'escalated'],
  escalated: ['assigned', 'resolved'],
};

export const canSosTransition = (from: SosStatus, to: SosStatus): boolean => sosTransitions[from].includes(to);
export const canTaskTransition = (from: TaskStatus, to: TaskStatus): boolean => taskTransitions[from].includes(to);

/**
 * What a task change does to its SOS, applied in the same database transaction.
 * Only applied when canSosTransition(current, effect) is true.
 */
export const sosEffectOfTask: Partial<Record<TaskStatus, SosStatus>> = {
  accepted: 'in_progress',
  resolved: 'resolved',
  escalated: 'escalated',
};

/** SOS statuses that still need action (counted as "open" on the dashboard). */
export const OPEN_SOS_STATUSES: readonly SosStatus[] = ['received', 'verified', 'assigned', 'in_progress', 'escalated'];
