import type { MySosDTO, SosStatus, SosType } from '@resqgrid/contracts';
import type { MyRequest } from '../offline/db';
import type { OutboxItem } from '../offline/engine';

/** One row on My requests: either still on this phone, or known to the server. */
export interface RequestRow {
  clientId: string;
  type: SosType;
  peopleCount: number;
  createdAt: number;
  /** Local state while the server has not confirmed it yet. */
  local: 'pending' | 'syncing' | 'failed' | null;
  lastError?: string;
  /** Server status once confirmed. */
  status: SosStatus | null;
  assigneeName: string | null;
  timeline: MySosDTO['timeline'];
}

/**
 * Merges what this phone queued with what the server knows. A request appears once:
 * the server's version wins as soon as it lists the same clientId.
 */
export function mergeRequests(local: readonly { req: MyRequest; item: OutboxItem | undefined }[], server: readonly MySosDTO[]): RequestRow[] {
  const byClient = new Map<string, RequestRow>();
  for (const { req, item } of local) {
    const state = item?.status;
    byClient.set(req.clientId, {
      clientId: req.clientId,
      type: req.type,
      peopleCount: req.peopleCount,
      createdAt: req.createdAt,
      local: state === 'pending' || state === 'syncing' || state === 'failed' ? state : null,
      lastError: item?.lastError,
      // Confirmed by sync but not yet in a /sos/mine answer: it is at least "received".
      status: state === 'done' ? 'received' : null,
      assigneeName: null,
      timeline: [],
    });
  }
  for (const s of server) {
    const mine = byClient.get(s.clientId);
    byClient.set(s.clientId, {
      clientId: s.clientId,
      type: s.type,
      peopleCount: s.peopleCount,
      createdAt: mine?.createdAt ?? s.timeline[0]?.at ?? 0,
      local: null,
      status: s.status,
      assigneeName: s.assigneeName,
      timeline: s.timeline,
    });
  }
  return [...byClient.values()].sort((a, b) => b.createdAt - a.createdAt);
}
