/**
 * Audit action codes written by the API → i18n keys with plain-language labels.
 * Used by the A2 activity feed and the A4 history, so both read the same way.
 */
export const KNOWN_ACTIONS = [
  'sos.create', 'sos.verify', 'sos.duplicate', 'sos.assign', 'sos.escalate',
  'task.accepted', 'task.on_the_way', 'task.reached', 'task.resolved', 'task.needs_help', 'task.escalated',
  'alert.create', 'alert.update', 'alert.approve', 'alert.publish', 'alert.cancel',
  'ack.confirm', 'citizen.login', 'citizen.assisted', 'shelter.update', 'shelter.nudge', 'guidance.ai_draft',
] as const;
export type KnownAction = (typeof KNOWN_ACTIONS)[number];

const KNOWN = new Set<string>(KNOWN_ACTIONS);

/** i18n key for an audit action; unknown codes fall back to a generic label (never a raw code). */
export function activityLabelKey(action: string): string {
  return KNOWN.has(action) ? `dashboard.action.${action.replace('.', '_')}` : 'dashboard.action.other';
}
