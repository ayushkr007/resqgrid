import type { HouseholdProfile } from '@resqgrid/contracts';
import { request } from '../../api/client';
import { useApi } from '../../api/useApi';
import { useSession } from '../../state/session';

/** The signed-in resident (citizen or guest): village and household profile. */
export function useResident(): { villageId: string | null; profile: Partial<HouseholdProfile> | null; isGuest: boolean } {
  const { actorKind, citizen, villageId } = useSession();
  return {
    villageId: citizen?.villageId ?? villageId,
    profile: actorKind === 'citizen' ? citizen?.profile ?? null : null,
    isGuest: actorKind === 'guest',
  };
}

/** The published alert for the village (with guidance), saved on the phone for offline use. */
export function useActiveAlert(villageId: string | null) {
  return useApi(
    (signal) => request('activeAlert', { query: { villageId: villageId! }, signal }),
    [villageId],
    { cacheKey: villageId ? `alert:${villageId}` : undefined, enabled: !!villageId, pollMs: 60_000 },
  );
}
