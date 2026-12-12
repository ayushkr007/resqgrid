import { API_PREFIX, buildPath, routes, type RouteKey } from '@resqgrid/contracts';

/** Base for API calls. Default '/api/v1' on the app's own origin (Vite proxies it to the API). */
export const apiBase = (): string => (import.meta.env?.VITE_API_BASE_URL || API_PREFIX).replace(/\/$/, '');

type QueryValue = string | number | boolean | undefined | null;

/** Builds the URL for a route key from the contracts table only, so a typo is a compile error. */
export function buildUrl(
  key: RouteKey,
  params?: Record<string, string | number>,
  query?: Record<string, QueryValue>,
  base: string = apiBase(),
): string {
  const path = buildPath(routes[key].path, params);
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(query ?? {})) if (v !== undefined && v !== null && v !== '') qs.set(k, String(v));
  const q = qs.toString();
  return `${base}${path}${q ? `?${q}` : ''}`;
}
