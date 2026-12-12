import {
  ACK_COVERAGE_STATUS, ALERT_STATUS, SHELTER_STATUS, SOS_STATUS, TASK_STATUS,
} from '@resqgrid/contracts';

/** Which vocabulary a status belongs to (several share a word, e.g. "assigned"). */
export type StatusKind = 'sos' | 'task' | 'shelter' | 'alert' | 'ack' | 'sync';

/** Dark text on a light tint; every pair passes 4.5:1 contrast. One look per meaning, used app-wide. */
export const TONES = {
  neutral: 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200',
  info: 'bg-sky-50 text-sky-800 ring-1 ring-inset ring-sky-200',
  assigned: 'bg-violet-50 text-violet-800 ring-1 ring-inset ring-violet-200',
  progress: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200',
  pending: 'bg-orange-50 text-orange-800 ring-1 ring-inset ring-orange-200',
  good: 'bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200',
  danger: 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-200',
  muted: 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-200',
} as const;
export type Tone = keyof typeof TONES;

export const STATUS_TONES: { [K in StatusKind]: Record<string, Tone> } = {
  sos: {
    received: 'neutral', verified: 'info', assigned: 'assigned', in_progress: 'progress',
    resolved: 'good', escalated: 'danger', duplicate: 'muted',
  } satisfies Record<(typeof SOS_STATUS)[number], Tone>,
  task: {
    assigned: 'assigned', accepted: 'info', on_the_way: 'progress', reached: 'progress',
    resolved: 'good', needs_help: 'danger', escalated: 'danger',
  } satisfies Record<(typeof TASK_STATUS)[number], Tone>,
  shelter: { ready: 'good', filling: 'progress', full: 'danger', stale: 'pending' } satisfies Record<(typeof SHELTER_STATUS)[number], Tone>,
  alert: {
    draft: 'neutral', approved: 'info', published: 'good', cancelled: 'danger', superseded: 'muted',
  } satisfies Record<(typeof ALERT_STATUS)[number], Tone>,
  ack: { acknowledged: 'good', citizens_only: 'progress', pending: 'danger' } satisfies Record<(typeof ACK_COVERAGE_STATUS)[number], Tone>,
  sync: { pending_sync: 'pending' },
};

export function statusLabelKey(kind: StatusKind, status: string): string {
  return kind === 'sync' ? 'status.pending_sync' : `status.${kind}.${status}`;
}
