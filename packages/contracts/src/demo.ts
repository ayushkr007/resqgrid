import type { Role } from './enums';

/**
 * Fixed ids shared by the seed script and the mock fixtures, so mock data and live data line up.
 * Village names and coordinates are PROVISIONAL until QA verifies them (docs/DECISIONS.md, D7).
 */
export const SEED = {
  district: 'dist-puri',
  block: 'blk-brahmagiri',
  gp: 'gp-arakhakuda',
  villageA: 'vil-arakhakuda',
  villageB: 'vil-puri-b',
  shelterA: 'shl-arakhakuda-1',
  alertDraft: 'alt-cyclone-daya',
  users: {
    collector: 'usr-collector',
    deoc: 'usr-deoc',
    block: 'usr-block',
    volunteer: 'usr-volunteer',
    shelter: 'usr-shelter',
  },
  citizen: 'cit-demo-1',
} as const;

/** Staff accounts for the demo quick switch. Password is set by the seed (see README), never shipped here. */
export const DEMO_STAFF_ACCOUNTS: readonly { identifier: string; name: string; role: Role; label: string }[] = [
  { identifier: 'collector@demo', name: 'Collector (demo)', role: 'collector', label: 'Collector · Puri' },
  { identifier: 'deoc@demo', name: 'DEOC Officer (demo)', role: 'deoc_officer', label: 'DEOC Officer · Puri' },
  { identifier: 'block@demo', name: 'Block Officer (demo)', role: 'block_officer', label: 'Block Officer · Brahmagiri' },
  { identifier: 'volunteer@demo', name: 'Volunteer (demo)', role: 'volunteer', label: 'Volunteer · Arakhakuda' },
  { identifier: 'shelter@demo', name: 'Shelter Manager (demo)', role: 'shelter_manager', label: 'Shelter Manager · Arakhakuda' },
];

/** 9000000001 is seeded as a returning citizen; 9000000002 is left free for a live sign-up. */
export const DEMO_CITIZEN_PHONES = { returning: '9000000001', fresh: '9000000002' } as const;
