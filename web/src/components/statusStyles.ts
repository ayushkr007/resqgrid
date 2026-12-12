import {
  ACK_COVERAGE_STATUS, ALERT_STATUS, SHELTER_STATUS, SOS_STATUS, TASK_STATUS,
} from '@resqgrid/contracts';

/** Which vocabulary a status belongs to (several share a word, e.g. "assigned"). */
export type StatusKind = 'sos' | 'task' | 'shelter' | 'alert' | 'ack' | 'sync';

/** Dark text on a light tint; every pair passes 4.5:1 contrast. One look per meaning, used app-wide. */
export const TONES = {
  neutral: 'bg-[#E3E8F2] text-[#23304F]',
  info: 'bg-[#DCEBFF] text-[#1E40AF]',
  assigned: 'bg-[#E6E1FF] text-[#4C1D95]',
  progress: 'bg-[#FFF1C2] text-[#7A4F00]',
  pending: 'bg-[#FDEBD3] text-[#8A3B05]',
  good: 'bg-[#DDF3E4] text-[#14652F]',
  danger: 'bg-[#FBDADA] text-[#9B1C1C]',
  muted: 'bg-[#EEF0F4] text-[#4A5675]',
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
