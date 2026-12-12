import type { GuidanceDTO, HouseholdProfile, Lang, Phase, ProfileKey } from '@resqgrid/contracts';

const PHASE_ORDER: Record<Phase, number> = { before: 0, during: 1, after: 2 };

/** Which guidance profiles apply to this household (general always applies). */
export function profileKeysFor(profile: Partial<HouseholdProfile> | null | undefined): Set<ProfileKey> {
  const keys = new Set<ProfileKey>();
  if (!profile) return keys;
  if (profile.fisherfolk) keys.add('fisherfolk');
  if (profile.farmer) keys.add('farmer');
  if (profile.elderly) keys.add('elderly');
  if (profile.disability) keys.add('disability');
  if (profile.pregnant) keys.add('pregnant');
  if (profile.children) keys.add('children');
  return keys;
}

export interface OrderedGuidance {
  item: GuidanceDTO;
  /** True when the card is specific to this household (not "general"). */
  forHousehold: boolean;
}

/**
 * Guidance in the chosen language that applies to this household, ordered:
 * phase (before → during → after), then household-specific before general, then original order.
 * Cards for profiles that do not apply are dropped. If the language has no cards, falls back to English.
 */
export function orderGuidance(
  items: readonly GuidanceDTO[],
  lang: Lang,
  profile: Partial<HouseholdProfile> | null | undefined,
): OrderedGuidance[] {
  const mine = profileKeysFor(profile);
  const inLang = items.filter((g) => g.lang === lang);
  const pool = inLang.length > 0 ? inLang : items.filter((g) => g.lang === 'en');
  return pool
    .map((item, index) => ({ item, index, forHousehold: item.profileKey !== 'general' && mine.has(item.profileKey) }))
    .filter(({ item, forHousehold }) => item.profileKey === 'general' || forHousehold)
    .sort((a, b) =>
      PHASE_ORDER[a.item.phase] - PHASE_ORDER[b.item.phase]
      || Number(b.forHousehold) - Number(a.forHousehold)
      || a.index - b.index)
    .map(({ item, forHousehold }) => ({ item, forHousehold }));
}

/** Groups ordered guidance by phase, keeping the order inside each group. */
export function groupByPhase(list: readonly OrderedGuidance[]): { phase: Phase; items: OrderedGuidance[] }[] {
  return (['before', 'during', 'after'] as const)
    .map((phase) => ({ phase, items: list.filter((g) => g.item.phase === phase) }))
    .filter((g) => g.items.length > 0);
}
