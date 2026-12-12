import { networkInterfaces } from 'node:os';
import { API_PREFIX } from '@resqgrid/contracts';
import { config } from './config';
import { openDb } from './db/connection';
import { migrate } from './db/migrate';
import { createApp, createLogger } from './app';

const cfg = config();
const log = createLogger(cfg);
const db = openDb(cfg.DATABASE_URL);
const latest = migrate(db, (m) => log.info(m));

const app = createApp({ db, cfg, log });
const server = app.listen(cfg.PORT, '0.0.0.0', () => {
  log.info({ db: cfg.DATABASE_URL, migration: latest, demoMode: cfg.DEMO_MODE }, 'ResQGrid API started');
  console.log(`\nResQGrid API on http://localhost:${cfg.PORT}${API_PREFIX}/health`);
  for (const a of Object.values(networkInterfaces()).flat()) {
    if (a && a.family === 'IPv4' && !a.internal) console.log(`              http://${a.address}:${cfg.PORT}${API_PREFIX}/health`);
  }
  if (cfg.DEMO_MODE) console.log('DEMO_MODE is ON: on-screen OTP and staff quick switch are enabled.\n');
});

function shutdown(): void {
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
