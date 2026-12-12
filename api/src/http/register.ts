import { createHash } from 'node:crypto';
import type { Request, Response, NextFunction, Router } from 'express';
import type { Logger } from 'pino';
import { z } from 'zod';
import { AppError, ok, routes, ValidationError, type RouteDef, type RouteKey, type Routes } from '@resqgrid/contracts';
import type { Config } from '../config';
import type { DB } from '../db/connection';
import { assertAccess } from '../middleware/guards';
import type { Actor } from './actor';
import type { GuidanceDrafter } from '../services/ai';

/** Everything a handler needs besides the request itself. */
export interface AppContext {
  db: DB;
  cfg: Config;
  log: Logger;
  /** AI guidance drafter; undefined when AI_PROVIDER=none. Tests inject a fake. */
  drafter?: GuidanceDrafter;
}

type Out<T> = T extends z.ZodType ? z.output<T> : undefined;
type Field<K extends RouteKey, F extends string> = Routes[K] extends Record<F, infer S> ? Out<S> : undefined;

export interface HandlerInput<K extends RouteKey> {
  actor: Actor;
  params: Field<K, 'params'>;
  query: Field<K, 'query'>;
  body: Field<K, 'req'>;
  req: Request;
  ctx: AppContext;
}

/** Handlers return the contract response type (input form, so defaults may be omitted). */
export type Handler<K extends RouteKey> = (
  input: HandlerInput<K>,
) => z.input<Routes[K]['res']> | Promise<z.input<Routes[K]['res']>>;

function parseOrThrow(schema: z.ZodType | undefined, value: unknown, where: string): unknown {
  if (!schema) return undefined;
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.length ? issue.path.join('.') : where;
    fields[key] ??= issue.message;
  }
  throw new ValidationError(`Invalid ${where}`, fields);
}

/**
 * Registers one route from the contracts table. The path, method, auth rule and every schema
 * come from `routes[key]`, so a handler cannot drift from the contract:
 * auth check → parse params/query/body → handler → check response (outside production) → envelope.
 *
 * Register literal paths (e.g. /sos/mine, /alerts/active) before their /:id siblings.
 */
export function register<K extends RouteKey>(router: Router, ctx: AppContext, key: K, handler: Handler<K>): void {
  const route = routes[key] as RouteDef;
  const method = route.method.toLowerCase() as 'get' | 'post' | 'put';

  router[method](route.path, async (req: Request, res: Response, next: NextFunction) => {
    try {
      assertAccess(req.actor, route);
      const input = {
        actor: req.actor,
        params: parseOrThrow(route.params, req.params, 'path'),
        query: parseOrThrow(route.query, req.query, 'query'),
        body: parseOrThrow(route.req, req.body ?? {}, 'body'),
        req,
        ctx,
      } as HandlerInput<K>;

      const result = await handler(input);

      let data: unknown = result;
      if (ctx.cfg.NODE_ENV !== 'production') {
        const checked = route.res.safeParse(result);
        if (!checked.success) {
          ctx.log.error({ route: key, issues: checked.error.issues }, 'Response does not match contract');
          throw new AppError('SERVER', `Response for ${key} does not match the contract`);
        }
        data = checked.data;
      }
      // GET responses carry an ETag computed from the data only (meta.ts changes every time), so a
      // poll with an unchanged result gets 304 Not Modified. Express answers 304 when it matches.
      if (route.method === 'GET') {
        const tag = createHash('sha1').update(JSON.stringify(data) ?? 'null').digest('base64url');
        res.setHeader('ETag', `"${tag}"`);
        res.setHeader('Cache-Control', 'no-cache');
      }
      res.json(ok(data));
    } catch (e) {
      next(e);
    }
  });
}
