import { http, HttpResponse, type HttpHandler } from 'msw';
import { err, ok, routes, type AlertDTO, type GuidanceDTO, type RouteKey } from '@resqgrid/contracts';
import { fixtures } from '@resqgrid/contracts/fixtures';
import { isLive } from '../api/live-switch';
import { apiBase } from '../api/url';
import { triageOverrides } from './triageMocks';
import { fieldOverrides } from './fieldMocks';
import { shelterOverrides } from './shelterMocks';
import { reportOverrides } from './reportMocks';
import { MockError } from './mockError';

const METHOD = { GET: http.get, POST: http.post, PUT: http.put } as const;
const MIN = 60_000;

/**
 * MOCK ONLY. A few fixtures hold fixed timestamps (an OTP that would already have expired) or
 * would ignore what was just saved (an alert draft). These small overrides keep mock-mode flows
 * believable; every result still has the exact contract shape. Live mode never runs this code.
 */
let mockAlert: AlertDTO | null = null;

function alertFromBody(body: Record<string, unknown>, base: AlertDTO): AlertDTO {
  const guidance = Array.isArray(body.guidance)
    ? (body.guidance as Record<string, unknown>[]).map((gd, i) => ({
        id: `gdn-mock-${i}`, alertId: base.id, phase: gd.phase, profileKey: gd.profileKey, lang: gd.lang,
        title: gd.title, body: gd.body, audioUrl: (gd.audioUrl as string | undefined) ?? null,
        aiDrafted: false, reviewedBy: 'DEOC Officer (demo)', reviewedAt: Date.now(),
      }))
    : base.guidance;
  return {
    ...base,
    source: String(body.source ?? base.source),
    severity: (body.severity as AlertDTO['severity']) ?? base.severity,
    title: String(body.title ?? base.title),
    titleOr: String(body.titleOr ?? base.titleOr),
    originalText: String(body.originalText ?? base.originalText),
    issuedAt: Number(body.issuedAt ?? base.issuedAt),
    expiresAt: Number(body.expiresAt ?? base.expiresAt),
    targetVillageIds: (body.targetVillageIds as string[] | undefined) ?? base.targetVillageIds,
    guidance: guidance as AlertDTO['guidance'],
  };
}

/** MOCK ONLY: three AI drafts (English + Odia each) so the review flow can be shown without an API key. */
const AI_DRAFTS = [
  { profileKey: 'general', en: ['Move to the shelter early', 'Leave before the wind gets strong. Take documents, medicines and drinking water.'], or: ['ଶୀଘ୍ର ଆଶ୍ରୟସ୍ଥଳୀକୁ ଯାଆନ୍ତୁ', 'ପବନ ବଢ଼ିବା ପୂର୍ବରୁ ବାହାରନ୍ତୁ। ଦସ୍ତାବିଜ, ଔଷଧ ଓ ପାନୀୟ ଜଳ ନିଅନ୍ତୁ।'] },
  { profileKey: 'fisherfolk', en: ['Bring boats ashore now', 'Do not go to sea. Pull boats above the high-tide line and tie nets down.'], or: ['ଏବେ ଡଙ୍ଗା କୂଳକୁ ଆଣନ୍ତୁ', 'ସମୁଦ୍ରକୁ ଯାଆନ୍ତୁ ନାହିଁ। ଡଙ୍ଗା ଜୁଆର ସୀମା ଉପରକୁ ଟାଣନ୍ତୁ।'] },
  { profileKey: 'elderly', en: ['Ask for help to move', 'Tell your village volunteer now if an elderly person needs help to reach the shelter.'], or: ['ଯିବାକୁ ସାହାଯ୍ୟ ମାଗନ୍ତୁ', 'ବୟସ୍କ ବ୍ୟକ୍ତିଙ୍କୁ ଆଶ୍ରୟସ୍ଥଳୀ ଯିବାକୁ ସାହାଯ୍ୟ ଦରକାର ହେଲେ ଏବେ ସ୍ୱେଚ୍ଛାସେବୀଙ୍କୁ ଜଣାନ୍ତୁ।'] },
] as const;
let aiSeq = 0;

function currentAlert(): AlertDTO {
  // The seeded Cyclone Daya alert starts as a draft, as it does on the real server after `npm run seed`.
  return (mockAlert ??= { ...fixtures.updateAlert });
}

type Override = (req: Request) => Promise<unknown> | unknown;
const overrides: Partial<Record<RouteKey, Override>> = {
  citizenOtp: () => ({ ...fixtures.citizenOtp, expiresAt: Date.now() + 5 * MIN }),
  listShelters: () => fixtures.listShelters.map((s) => ({ ...s, lastVerifiedAt: Date.now() - 25 * MIN })),
  getShelter: () => ({ ...fixtures.getShelter, lastVerifiedAt: Date.now() - 25 * MIN }),
  createAlert: async (req) => (mockAlert = alertFromBody(await req.json(), { ...fixtures.createAlert, status: 'draft' })),
  updateAlert: async (req) => (mockAlert = alertFromBody(await req.json(), mockAlert ?? fixtures.updateAlert)),
  getAlert: () => currentAlert(),
  approveAlert: () => {
    const a = currentAlert();
    if (a.guidance.some((g) => g.aiDrafted && !g.reviewedBy)) throw new MockError('CONFLICT', 'Review all AI-drafted guidance first', 409);
    return (mockAlert = { ...a, status: 'approved', approvedBy: 'Collector (demo)', approvedAt: Date.now() });
  },
  draftGuidance: async () => {
    await new Promise((r) => setTimeout(r, 1500)); // the real call takes 10–40 s
    const a = currentAlert();
    const cards: GuidanceDTO[] = AI_DRAFTS.flatMap((d) => (['en', 'or'] as const).map((lang) => ({
      id: `gdn-ai-${++aiSeq}`, alertId: a.id, phase: 'before' as const, profileKey: d.profileKey, lang,
      title: d[lang][0], body: d[lang][1], audioUrl: null, aiDrafted: true, reviewedBy: null, reviewedAt: null,
    })));
    mockAlert = { ...a, guidance: [...a.guidance, ...cards] };
    return cards;
  },
  reviewGuidance: async (req) => {
    const id = new URL(req.url).pathname.split('/').pop();
    const body = (await req.json()) as Partial<GuidanceDTO>;
    const a = currentAlert();
    const old = a.guidance.find((g) => g.id === id);
    if (!old) throw new MockError('NOT_FOUND', 'Guidance not found', 404);
    const updated: GuidanceDTO = { ...old, title: body.title ?? old.title, body: body.body ?? old.body, reviewedBy: 'DEOC Officer (demo)', reviewedAt: Date.now() };
    mockAlert = { ...a, guidance: a.guidance.map((g) => (g.id === id ? updated : g)) };
    return updated;
  },
  publishAlert: () => (mockAlert = { ...(mockAlert ?? fixtures.publishAlert), status: 'published', publishedAt: Date.now() }),
  cancelAlert: () => (mockAlert = { ...(mockAlert ?? fixtures.cancelAlert), status: 'cancelled', cancelReason: 'Drill ended' }),
  listAlerts: () => (mockAlert && mockAlert.id !== fixtures.listAlerts[0]?.id ? [mockAlert, ...fixtures.listAlerts] : mockAlert ? [mockAlert] : fixtures.listAlerts),
};

/**
 * One handler per contracts route, answering with that route's fixture. Routes already live
 * (LIVE_ROUTES) are skipped so their requests reach the real API through the Vite proxy.
 * Static paths are registered before parameterised ones so /sos/mine is not caught by /sos/:id.
 */
export function buildHandlers(): HttpHandler[] {
  const keys = (Object.keys(routes) as RouteKey[])
    .filter((k) => !isLive(k))
    .sort((a, b) => Number(routes[a].path.includes(':')) - Number(routes[b].path.includes(':')));
  return keys.map((key) => {
    const route = routes[key];
    return METHOD[route.method](`${apiBase()}${route.path}`, async ({ request }) => {
      await new Promise((r) => setTimeout(r, 250)); // feel of a real network
      const override = shelterOverrides[key] ?? overrides[key] ?? triageOverrides[key] ?? fieldOverrides[key] ?? reportOverrides[key];
      try {
        return HttpResponse.json(ok(override ? await override(request) : fixtures[key]));
      } catch (e) {
        if (e instanceof MockError) return HttpResponse.json(err({ code: e.code, message: e.message }), { status: e.status });
        throw e;
      }
    });
  });
}
