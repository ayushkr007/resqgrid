import { http, HttpResponse, type HttpHandler } from 'msw';
import { ok, routes, type RouteKey } from '@resqgrid/contracts';
import { fixtures } from '@resqgrid/contracts/fixtures';
import { isLive } from '../api/live-switch';
import { apiBase } from '../api/url';

const METHOD = { GET: http.get, POST: http.post, PUT: http.put } as const;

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
    return METHOD[route.method](`${apiBase()}${route.path}`, async () => {
      await new Promise((r) => setTimeout(r, 250)); // feel of a real network
      return HttpResponse.json(ok(fixtures[key]));
    });
  });
}
