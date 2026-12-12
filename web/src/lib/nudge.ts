/** The control room asked for an update that the manager has not yet answered with a save. */
export function nudgeOutstanding(s: { lastNudgedAt: number | null; lastVerifiedAt: number | null }): boolean {
  return s.lastNudgedAt !== null && s.lastNudgedAt > (s.lastVerifiedAt ?? 0);
}
