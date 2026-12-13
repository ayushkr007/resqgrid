import {
  ApiError as ApiErrorSchema, EnvelopeErr, envelopeOk, routes,
  type ApiErrorBody, type RouteKey, type RouteParams, type RouteQuery, type RouteReq, type RouteRes,
} from '@resqgrid/contracts';
import { getDeviceId, useSession } from '../state/session';
import { buildUrl } from './url';

/** An error returned by the API in the standard envelope (or a network failure: code NETWORK). */
export class ApiError extends Error {
  constructor(
    readonly code: ApiErrorBody['code'] | 'NETWORK',
    message: string,
    readonly status: number,
    readonly fields?: Record<string, string>,
    readonly retryAfterSec?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export class ContractMismatchError extends Error {
  constructor(readonly routeKey: RouteKey, detail: string) {
    super(`Contract mismatch on route "${routeKey}": ${detail}`);
    this.name = 'ContractMismatchError';
  }
}

type Opts<K extends RouteKey> =
  & (RouteParams<K> extends undefined ? { params?: undefined } : { params: RouteParams<K> })
  & (RouteQuery<K> extends undefined ? { query?: undefined } : { query: RouteQuery<K> })
  & (RouteReq<K> extends undefined ? { body?: undefined } : { body: RouteReq<K> })
  & { signal?: AbortSignal };

/**
 * Public routes (sign-in, quick switch, OTP, guest, public lists) never send the saved login:
 * they don't need it, and a stale login (e.g. an account removed by a demo reset) would
 * otherwise be rejected before the user could sign in again.
 */
function authHeaders(isPublic: boolean): Record<string, string> {
  const { token, actorKind } = useSession.getState();
  const h: Record<string, string> = { Accept: 'application/json' };
  if (token && !isPublic) h.Authorization = `Bearer ${token}`;
  if (actorKind !== 'staff') h['X-Device-Id'] = getDeviceId();
  return h;
}

/**
 * The only way the app talks to the API. Everything (method, path, body and response shapes)
 * comes from the contracts route table, and both directions are validated at runtime.
 */
export async function request<K extends RouteKey>(key: K, ...args: {} extends Opts<K> ? [Opts<K>?] : [Opts<K>]): Promise<RouteRes<K>> {
  const opts = (args[0] ?? {}) as { params?: Record<string, string | number>; query?: Record<string, unknown>; body?: unknown; signal?: AbortSignal };
  const route = routes[key] as (typeof routes)[RouteKey];

  let body: string | undefined;
  if ('req' in route && route.req) {
    const parsed = route.req.safeParse(opts.body);
    if (!parsed.success) {
      const fields: Record<string, string> = {};
      for (const issue of parsed.error.issues) fields[issue.path.join('.') || '_'] = issue.message;
      throw new ApiError('VALIDATION', 'Please check the highlighted fields.', 400, fields);
    }
    body = JSON.stringify(parsed.data);
  }

  const headers = authHeaders(route.auth === 'public');
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetch(buildUrl(key, opts.params, opts.query as Record<string, string | number | undefined>), {
      method: route.method,
      headers,
      body,
      signal: opts.signal,
    });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new ApiError('NETWORK', 'No connection to the server.', 0);
  }

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new ApiError('SERVER', `Unexpected response (${res.status}).`, res.status);
  }

  const failure = EnvelopeErr.safeParse(json);
  if (failure.success) {
    const e = failure.data.error;
    throw new ApiError(e.code, e.message, res.status, e.fields, e.retryAfterSec);
  }

  const success = envelopeOk(route.res).safeParse(json);
  if (!success.success) {
    const detail = success.error.issues.slice(0, 3).map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    console.error(new ContractMismatchError(key, detail));
    if (import.meta.env.DEV) throw new ContractMismatchError(key, detail);
    // Production: never show a blank screen for a shape drift; return the raw data.
    return (json as { data: RouteRes<K> }).data;
  }
  return success.data.data as RouteRes<K>;
}

export const isApiError = (e: unknown): e is ApiError => e instanceof ApiError;
export { ApiErrorSchema };
