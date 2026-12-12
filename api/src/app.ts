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

export function createLogger(cfg: Config): Logger {
  return pino({ level: cfg.NODE_ENV === 'test' ? 'silent' : cfg.LOG_LEVEL });
}

/** Builds the Express app. The database and config are passed in so tests can use an in-memory DB. */
export function createApp(deps: { db: DB; cfg: Config; log?: Logger }): Express {
  const log = deps.log ?? createLogger(deps.cfg);
  const ctx: AppContext = { db: deps.db, cfg: deps.cfg, log };

  const app = express();
  app.disable('x-powered-by');
  app.set('etag', 'strong'); // dashboard polling gets 304 when nothing changed
  app.use(cors({ origin: deps.cfg.CORS_ORIGIN }));
  app.use(express.json({ limit: '64kb' }));
  if (deps.cfg.NODE_ENV !== 'test') {
    app.use(pinoHttp({ logger: log, autoLogging: { ignore: (req) => req.url === `${API_PREFIX}/health` } }));
  }
  app.use(authenticate(deps.cfg));

  const v1 = Router();

  register(v1, ctx, 'health', ({ ctx: c }) => {
    c.db.prepare('SELECT 1').get();
    return { dbOk: true, lastMigration: latestMigration(c.db), demoMode: c.cfg.DEMO_MODE };
  });

  // Domain modules (auth, citizen, geo, alerts, …) are registered here from Phase 2.

  app.use(API_PREFIX, v1);
  app.use(notFound);
  app.use(errorHandler(log));
  return app;
}
