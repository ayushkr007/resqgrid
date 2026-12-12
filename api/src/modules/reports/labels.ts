import type { SosStatus, SosType, SupplyStatus } from '@resqgrid/contracts';

/** Plain-English words used by the timeline and the SITREP. */
export const SOS_TYPE_LABEL: Record<SosType, string> = {
  evacuation: 'Evacuation', medical: 'Medical', food_water: 'Food and water', trapped: 'Trapped', other: 'Other',
};

export const SOS_STATUS_LABEL: Record<SosStatus, string> = {
  received: 'received, not yet verified', verified: 'verified, not yet assigned', assigned: 'assigned, volunteer not started',
  in_progress: 'volunteer on the way', resolved: 'resolved', escalated: 'escalated', duplicate: 'duplicate',
};

export const people = (n: number) => `${n} ${n === 1 ? 'person' : 'people'}`;

/** "Medical SOS, 2 people" */
export const sosTitle = (type: SosType, count: number) => `${SOS_TYPE_LABEL[type]} SOS, ${people(count)}`;

/** "Cyclone Daya" from "Cyclone Daya — severe cyclone warning (SIMULATED)". */
export const shortAlertTitle = (title: string) => title.split(' — ')[0]!.trim();

const SUPPLY_NAME: Record<string, string> = { food: 'food', water: 'water', med: 'medicines', power: 'power', toilets: 'toilets' };

/** "water low, food out" — only the supplies that are not ok. Empty string when all are ok or unknown. */
export function supplyProblems(supplies: Record<string, SupplyStatus> | null | undefined): string {
  if (!supplies) return '';
  return Object.entries(supplies)
    .filter(([, v]) => v === 'low' || v === 'out')
    .map(([k, v]) => `${SUPPLY_NAME[k] ?? k} ${v}`)
    .join(', ');
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
