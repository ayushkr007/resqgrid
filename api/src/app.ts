import express, { Router, type Express } from 'express';
import cors from 'cors';
import { pino, type Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { API_PREFIX } from '@resqgrid/contracts';
import type { Config } from './config';
import type { DB } from './db/connection';
import { latestMigration } from './db/migrate';
import { authenticate } from './middleware/auth';
import { errorHandler, notFound } from './middleware/error';
import { register, type AppContext } from './http/register';
import { registerAuthRoutes } from './modules/auth/auth.routes';
import { registerCitizenRoutes } from './modules/citizen/citizen.routes';
import { registerGeoRoutes } from './modules/geo/geo.routes';
import { registerAlertRoutes } from './modules/alerts/alerts.routes';
import { registerAckRoutes } from './modules/acknowledgements/ack.routes';
import { registerDashboardRoutes } from './modules/dashboard/dashboard.routes';
import { registerShelterRoutes } from './modules/shelters/shelters.routes';
import { registerSosRoutes } from './modules/sos/sos.routes';
import { registerTaskRoutes } from './modules/tasks/tasks.routes';
import { registerSyncRoutes } from './modules/sync/sync.routes';
import { registerAuditRoutes } from './modules/audit/audit.routes';
import { registerReportRoutes } from './modules/reports/reports.routes';
import { createAnthropicDrafter, type GuidanceDrafter } from './services/ai';

/**
 * Request logs must never contain login tokens or device ids: anyone who can read the logs could
 * replay a token. pino-http logs request headers by default, so these are masked.
 */
export const LOG_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers["x-device-id"]',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
];

export function createLogger(cfg: Config, destination?: pino.DestinationStream): Logger {
  const options = {
    level: cfg.NODE_ENV === 'test' && !destination ? 'silent' : cfg.LOG_LEVEL,
    redact: { paths: LOG_REDACT_PATHS, censor: '[redacted]' },
  };
  return destination ? pino(options, destination) : pino(options);
}

/** Builds the Express app. The database and config are passed in so tests can use an in-memory DB. */
export function createApp(deps: { db: DB; cfg: Config; log?: Logger; drafter?: GuidanceDrafter }): Express {
  const log = deps.log ?? createLogger(deps.cfg);
  const drafter = deps.drafter ?? (deps.cfg.AI_PROVIDER === 'anthropic' ? createAnthropicDrafter(deps.cfg) : undefined);
  const ctx: AppContext = { db: deps.db, cfg: deps.cfg, log, drafter };

  const app = express();
  app.disable('x-powered-by');
  // GET routes set their own ETag from the data (see register.ts); polls of unchanged data get 304.
  app.set('etag', false);
  app.use(cors({ origin: deps.cfg.CORS_ORIGIN }));
  app.use(express.json({ limit: '64kb' }));
  if (deps.cfg.NODE_ENV !== 'test') {
    app.use(pinoHttp({ logger: log, autoLogging: { ignore: (req) => req.url === `${API_PREFIX}/health` } }));
  }
  app.use(authenticate(deps.cfg, deps.db));

  const v1 = Router();

  register(v1, ctx, 'health', ({ ctx: c }) => {
    c.db.prepare('SELECT 1').get();
    return { dbOk: true, lastMigration: latestMigration(c.db), demoMode: c.cfg.DEMO_MODE };
  });

  registerAuthRoutes(v1, ctx);
  registerCitizenRoutes(v1, ctx);
  registerGeoRoutes(v1, ctx);
  registerAlertRoutes(v1, ctx);
  registerAckRoutes(v1, ctx);
  registerDashboardRoutes(v1, ctx);
  registerShelterRoutes(v1, ctx);
  registerSosRoutes(v1, ctx);
  registerTaskRoutes(v1, ctx);
  registerSyncRoutes(v1, ctx);
  registerAuditRoutes(v1, ctx);
  registerReportRoutes(v1, ctx);

  app.use(API_PREFIX, v1);
  app.use(notFound);
  app.use(errorHandler(log));
  return app;
}
