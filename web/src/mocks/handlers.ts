import { http, HttpResponse, type HttpHandler } from 'msw';
import { ok, routes, type AlertDTO, type RouteKey } from '@resqgrid/contracts';
import { fixtures } from '@resqgrid/contracts/fixtures';
import { isLive } from '../api/live-switch';
import { apiBase } from '../api/url';
import { triageOverrides } from './triageMocks';
import { fieldOverrides } from './fieldMocks';
import { shelterOverrides } from './shelterMocks';
import { reportOverrides } from './reportMocks';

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

type Override = (req: Request) => Promise<unknown> | unknown;
const overrides: Partial<Record<RouteKey, Override>> = {
  citizenOtp: () => ({ ...fixtures.citizenOtp, expiresAt: Date.now() + 5 * MIN }),
  listShelters: () => fixtures.listShelters.map((s) => ({ ...s, lastVerifiedAt: Date.now() - 25 * MIN })),
  getShelter: () => ({ ...fixtures.getShelter, lastVerifiedAt: Date.now() - 25 * MIN }),
  createAlert: async (req) => (mockAlert = alertFromBody(await req.json(), { ...fixtures.createAlert, status: 'draft' })),
  updateAlert: async (req) => (mockAlert = alertFromBody(await req.json(), mockAlert ?? fixtures.updateAlert)),
  getAlert: () => mockAlert ?? fixtures.getAlert,
  approveAlert: () => (mockAlert = { ...(mockAlert ?? fixtures.approveAlert), status: 'approved', approvedBy: 'Collector (demo)', approvedAt: Date.now() }),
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
      return HttpResponse.json(ok(override ? await override(request) : fixtures[key]));
    });
  });
}
