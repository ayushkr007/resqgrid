/**
 * Mock responses, one per route key. The web app serves these through MSW until each module goes
 * live; test/contract.test.ts parses every one against its route's response schema.
 *
 * All data is fictional demo data for a SIMULATED drill. Puri village names, Odia spellings and
 * coordinates are PROVISIONAL until QA verifies them (docs/DECISIONS.md, D7).
 */
import { SEED } from '../src/demo';
import type { RouteKey, RouteRes } from '../src/routes';

const MIN = 60_000;
const HOUR = 60 * MIN;
/** 12 Dec 2026, 10:00 IST. */
const T0 = Date.UTC(2026, 11, 12, 4, 30);

const UUID = {
  device: '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f',
  sosClient: '0e3a6b9c-1d2e-4f30-9a4b-5c6d7e8f9a0b',
  sosClient2: '7b8c9d0e-1f2a-4b3c-8d4e-5f6a7b8c9d0e',
  ackClient: '2a3b4c5d-6e7f-4a8b-9c0d-1e2f3a4b5c6d',
  shelterClient: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f',
  taskClient: '4d5e6f7a-8b9c-4d0e-9f1a-2b3c4d5e6f7a',
};

const ref = {
  district: { id: SEED.district, name: 'Puri', nameOr: 'ପୁରୀ' },
  block: { id: SEED.block, name: 'Brahmagiri', nameOr: 'ବ୍ରହ୍ମଗିରି' },
  gp: { id: SEED.gp, name: 'Arakhakuda GP', nameOr: 'ଆରଖକୁଦ ଗ୍ରାମ ପଞ୍ଚାୟତ' },
};

const villageA = { id: SEED.villageA, name: 'Arakhakuda', nameOr: 'ଆରଖକୁଦ', lat: 19.733, lng: 85.611, ...ref };
const villageB = { id: SEED.villageB, name: 'Puri village B (TBC)', nameOr: 'ଗ୍ରାମ B', lat: 19.76, lng: 85.65, ...ref };

const staff = {
  collector: { id: SEED.users.collector, name: 'Collector (demo)', role: 'collector' as const, jurisdiction: { type: 'district' as const, id: SEED.district, name: 'Puri' } },
  deoc: { id: SEED.users.deoc, name: 'DEOC Officer (demo)', role: 'deoc_officer' as const, jurisdiction: { type: 'district' as const, id: SEED.district, name: 'Puri' } },
};

const vul = { elderly: true, disability: false, pregnant: false, children: false };
const profile = { ...vul, fisherfolk: true, farmer: false };

const guidance = [
  { id: 'gdn-1', alertId: SEED.alertDraft, phase: 'before' as const, profileKey: 'general' as const, lang: 'en' as const, title: 'Prepare to evacuate', body: 'Pack documents, medicines and drinking water. Go to the nearest cyclone shelter when told.', audioUrl: null, aiDrafted: false, reviewedBy: 'Collector (demo)', reviewedAt: T0 },
  { id: 'gdn-2', alertId: SEED.alertDraft, phase: 'before' as const, profileKey: 'general' as const, lang: 'or' as const, title: 'ଘର ଛାଡ଼ିବାକୁ ପ୍ରସ୍ତୁତ ହୁଅନ୍ତୁ', body: 'ଜରୁରୀ ଦସ୍ତାବିଜ, ଔଷଧ ଓ ପାନୀୟ ଜଳ ସାଙ୍ଗରେ ରଖନ୍ତୁ।', audioUrl: null, aiDrafted: false, reviewedBy: 'Collector (demo)', reviewedAt: T0 },
  { id: 'gdn-3', alertId: SEED.alertDraft, phase: 'before' as const, profileKey: 'fisherfolk' as const, lang: 'en' as const, title: 'Do not go to sea', body: 'All fishing must stop. Secure boats and nets above the high-tide line.', audioUrl: null, aiDrafted: false, reviewedBy: 'Collector (demo)', reviewedAt: T0 },
  { id: 'gdn-4', alertId: SEED.alertDraft, phase: 'before' as const, profileKey: 'elderly' as const, lang: 'en' as const, title: 'Arrange help early', body: 'Tell your village volunteer now if an elderly person needs help to reach the shelter.', audioUrl: null, aiDrafted: false, reviewedBy: 'Collector (demo)', reviewedAt: T0 },
];

const alertBase = {
  id: SEED.alertDraft,
  source: 'IMD bulletin (SIMULATED DRILL)',
  severity: 'severe' as const,
  title: 'Cyclone Daya — severe cyclone warning (SIMULATED)',
  titleOr: 'ଘୂର୍ଣ୍ଣିବାତ୍ୟା ଦୟା — ଗୁରୁତର ଚେତାବନୀ (ଅଭ୍ୟାସ)',
  originalText: 'SIMULATED DRILL. A severe cyclonic storm is expected to cross the Puri coast within 24 hours. Coastal villages should prepare to evacuate.',
  issuedAt: T0,
  expiresAt: T0 + 24 * HOUR,
  demoSimulated: true as const,
  createdBy: 'DEOC Officer (demo)',
  approvedBy: 'Collector (demo)',
  approvedAt: T0 + 10 * MIN,
  publishedAt: T0 + 15 * MIN,
  cancelReason: null,
  targetVillageIds: [SEED.villageA, SEED.villageB],
};
const alertPublished = { ...alertBase, status: 'published' as const, guidance };

const sos = {
  id: 'sos-1',
  clientId: UUID.sosClient,
  source: 'citizen_app' as const,
  villageId: SEED.villageA,
  villageName: 'Arakhakuda',
  citizenId: SEED.citizen,
  callbackPhone: '+91 90•••••001',
  type: 'medical' as const,
  peopleCount: 2,
  vulnerability: vul,
  lat: 19.734,
  lng: 85.612,
  note: 'Grandmother cannot walk',
  priority: 'high' as const,
  status: 'received' as const,
  duplicateOf: null,
  escalatedTo: null,
  assignedTo: null,
  createdAt: T0 + 40 * MIN,
  receivedAt: T0 + 42 * MIN,
  assignedAt: null,
  resolvedAt: null,
};
const sosAssigned = { ...sos, status: 'assigned' as const, assignedTo: { userId: SEED.users.volunteer, name: 'Volunteer (demo)' }, assignedAt: T0 + 47 * MIN };

const task = {
  id: 'tsk-1',
  sosId: sos.id,
  villageId: SEED.villageA,
  villageName: 'Arakhakuda',
  assigneeUserId: SEED.users.volunteer,
  assigneeName: 'Volunteer (demo)',
  assignedByName: 'DEOC Officer (demo)',
  title: 'Medical help: 2 people, elderly',
  titleOr: 'ଚିକିତ୍ସା ସହାୟତା: ୨ ଜଣ, ବୟସ୍କ',
  priority: 'high' as const,
  status: 'assigned' as const,
  location: { lat: 19.734, lng: 85.612 },
  callbackPhone: '+919000000001',
  outcomeNote: null,
  photoUrl: null,
  createdAt: T0 + 47 * MIN,
  acceptedAt: null,
  reachedAt: null,
  resolvedAt: null,
};

const supplies = { food: 'ok' as const, water: 'low' as const, med: 'ok' as const, power: 'ok' as const, toilets: 'ok' as const };
const shelter = {
  id: SEED.shelterA,
  villageId: SEED.villageA,
  name: 'Arakhakuda Multipurpose Cyclone Shelter',
  nameOr: 'ଆରଖକୁଦ ବହୁମୁଖୀ ବାତ୍ୟା ଆଶ୍ରୟସ୍ଥଳୀ',
  lat: 19.735,
  lng: 85.613,
  capacity: 400,
  occupancy: 180,
  status: 'filling' as const,
  facilities: { water: true, toilet: true, medical: true, power: true },
  supplies,
  readiness: { doors: true, generator: true, firstAid: true },
  lastVerifiedAt: T0 + 50 * MIN,
  managerName: 'Shelter Manager (demo)',
  lastNudgedAt: null,
  openNeeds: [{ id: 'need-1', item: 'Drinking water packets', quantity: 200, status: 'open' as const, createdAt: T0 + 50 * MIN }],
};

const citizen = {
  id: SEED.citizen,
  phoneMasked: '+91 90•••••001',
  name: 'Demo Citizen',
  villageId: SEED.villageA,
  lang: 'or' as const,
  profile,
  createdVia: 'otp' as const,
  createdAt: T0 - 24 * HOUR,
};

const coverageA = { villageId: SEED.villageA, villageName: 'Arakhakuda', villageNameOr: 'ଆରଖକୁଦ', status: 'citizens_only' as const, citizenCount: 12, volunteerConfirmed: false, acknowledgedAt: T0 + 20 * MIN };
const coverageB = { villageId: SEED.villageB, villageName: 'Puri village B (TBC)', villageNameOr: 'ଗ୍ରାମ B', status: 'pending' as const, citizenCount: 0, volunteerConfirmed: false, acknowledgedAt: null };

const token = 'mock.jwt.token';

export const fixtures: { [K in RouteKey]: RouteRes<K> } = {
  health: { dbOk: true, lastMigration: '001_init.sql', demoMode: true },

  login: { token, expiresAt: T0 + 12 * HOUR, user: staff.deoc },
  demoSwitch: { token, expiresAt: T0 + 12 * HOUR, user: staff.collector },
  citizenOtp: { otpRequestId: 'otp-1', expiresAt: T0 + 5 * MIN, resendAfterSec: 30, demoOtp: '482913' },
  citizenVerify: { token, expiresAt: T0 + 30 * 24 * HOUR, isNew: false, citizen },
  guest: { token, expiresAt: T0 + 30 * 24 * HOUR },

  citizenMe: citizen,
  citizenUpdate: citizen,
  assistedSignup: { ...citizen, id: 'cit-assisted-1', name: 'Resident (assisted)', phoneMasked: '+91 98•••••210', createdVia: 'assisted' },

  listVillages: [villageA, villageB],
  geoTree: [{ ...ref.district, blocks: [{ ...ref.block, gps: [{ ...ref.gp, villages: [
    { id: villageA.id, name: villageA.name, nameOr: villageA.nameOr, lat: villageA.lat, lng: villageA.lng },
    { id: villageB.id, name: villageB.name, nameOr: villageB.nameOr, lat: villageB.lat, lng: villageB.lng },
  ] }] }] }],

  createAlert: { ...alertBase, status: 'draft', approvedBy: null, approvedAt: null, publishedAt: null, guidance },
  listAlerts: [alertPublished],
  getAlert: alertPublished,
  updateAlert: { ...alertBase, status: 'draft', approvedBy: null, approvedAt: null, publishedAt: null, guidance },
  approveAlert: { ...alertBase, status: 'approved', publishedAt: null, guidance },
  publishAlert: alertPublished,
  cancelAlert: { ...alertPublished, status: 'cancelled', cancelReason: 'Drill ended' },
  activeAlert: alertPublished,
  draftGuidance: [{ ...guidance[0]!, id: 'gdn-draft-1', aiDrafted: true, reviewedBy: null, reviewedAt: null }],
  reviewGuidance: guidance[0]!,

  createAck: { id: 'ack-1', alertId: SEED.alertDraft, villageId: SEED.villageA, source: 'citizen', createdAt: T0 + 20 * MIN, duplicate: false },
  ackCoverage: [coverageA, coverageB],

  createSos: sos,
  listSos: [sos],
  mySos: [{
    id: sos.id, clientId: sos.clientId, type: 'medical', peopleCount: 2, status: 'assigned', assigneeName: 'Volunteer (demo)',
    timeline: [{ status: 'received', at: sos.receivedAt }, { status: 'assigned', at: T0 + 47 * MIN }],
  }],
  getSos: sos,
  verifySos: { ...sos, status: 'verified' },
  duplicateSos: { ...sos, id: 'sos-2', clientId: UUID.sosClient2, status: 'duplicate', duplicateOf: sos.id },
  assignSos: task,
  listVolunteers: [
    { id: SEED.users.volunteer, name: 'Volunteer (demo)', villageId: SEED.villageA, villageName: 'Arakhakuda', openTasks: 0, distanceM: 120 },
  ],
  escalateSos: { ...sos, status: 'escalated', escalatedTo: 'collector' },

  myTasks: [task],
  getTask: task,
  transitionTask: { ...task, status: 'accepted', acceptedAt: T0 + 49 * MIN },

  listShelters: [shelter],
  getShelter: shelter,
  updateShelter: shelter,
  nudgeShelter: { sent: true },

  sync: {
    results: [
      { clientId: UUID.sosClient, status: 'accepted', serverId: sos.id },
      { clientId: UUID.ackClient, status: 'duplicate', serverId: 'ack-1' },
      { clientId: UUID.taskClient, status: 'rejected', error: { code: 'FORBIDDEN', message: 'Only the assigned volunteer can update this task' } },
    ],
    serverTime: T0 + 45 * MIN,
  },

  dashboard: {
    activeAlert: { ...alertBase, status: 'published' },
    kpis: { ackPct: 0.5, ackNum: 1, ackDen: 2, sosOpen: 1, assignMedianSec: 300, sheltersVerified2h: 1, sheltersTotal: 1, sosResolved: 0 },
    map: {
      villages: [
        { id: villageA.id, lat: villageA.lat, lng: villageA.lng, label: 'Arakhakuda', ack: 'citizens_only' },
        { id: villageB.id, lat: villageB.lat, lng: villageB.lng, label: 'Puri village B (TBC)', ack: 'pending' },
      ],
      shelters: [{ id: shelter.id, lat: shelter.lat, lng: shelter.lng, label: shelter.name, status: 'filling' }],
      sos: [{ id: sos.id, lat: 19.734, lng: 85.612, label: 'Medical · 2 people', priority: 'high', status: 'received' }],
    },
    queue: [sos],
    unacknowledged: [coverageB],
    activity: [
      { id: 'aud-2', actorName: 'Citizen +91 90•••••001', action: 'sos.create', entityType: 'sos', entityId: sos.id, createdAt: sos.receivedAt },
      { id: 'aud-1', actorName: 'DEOC Officer (demo)', action: 'alert.publish', entityType: 'alert', entityId: SEED.alertDraft, createdAt: T0 + 15 * MIN },
    ],
  },
  villageTimeline: {
    villageId: SEED.villageA,
    villageName: 'Arakhakuda',
    entries: [
      { id: 'tl-1', at: T0 + 15 * MIN, kind: 'alert.published', title: 'Cyclone Daya warning published (SIMULATED)', actorName: 'DEOC Officer (demo)', entityType: 'alert', entityId: SEED.alertDraft },
      { id: 'tl-2', at: T0 + 20 * MIN, kind: 'ack', title: '12 citizens acknowledged', actorName: 'Citizens', entityType: 'alert', entityId: SEED.alertDraft },
      { id: 'tl-3', at: sos.receivedAt, kind: 'sos.received', title: 'Medical SOS, 2 people', actorName: 'Citizen +91 90•••••001', entityType: 'sos', entityId: sos.id },
      { id: 'tl-4', at: T0 + 47 * MIN, kind: 'sos.assigned', title: 'Assigned to Volunteer (demo)', actorName: 'DEOC Officer (demo)', entityType: 'sos', entityId: sos.id },
    ],
  },
  sitrep: {
    jurisdiction: 'Puri district',
    from: T0,
    to: T0 + 2 * HOUR,
    verified: ['Cyclone Daya drill warning published at 10:15 to 2 villages', 'Arakhakuda shelter at 180 of 400, water low'],
    unverified: ['1 SOS awaiting verification'],
    pending: ['Puri village B has not acknowledged the warning'],
    officers: [
      { name: 'DEOC Officer (demo)', role: 'deoc_officer', actions: 4 },
      { name: 'Volunteer (demo)', role: 'volunteer', actions: 2 },
    ],
    generatedAt: T0 + 2 * HOUR,
  },
  audit: [
    { id: 'aud-3', actorKind: 'staff', actorName: 'DEOC Officer (demo)', action: 'sos.assign', entityType: 'sos', entityId: sos.id, before: { status: 'verified' }, after: { status: 'assigned' }, createdAt: sosAssigned.assignedAt },
  ],
};

export const FIXTURE_IDS = UUID;
