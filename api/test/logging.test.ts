import { describe, expect, it } from 'vitest';
import { Writable } from 'node:stream';
import request from 'supertest';
import { createApp, createLogger } from '../src/app';
import { signStaff } from '../src/services/tokens';
import { testConfig, testDb } from './helpers';

describe('request logs never contain secrets', () => {
  it('masks Authorization and X-Device-Id headers', async () => {
    const lines: string[] = [];
    const sink = new Writable({ write(chunk, _enc, done) { lines.push(String(chunk)); done(); } });
    const cfg = testConfig({ LOG_LEVEL: 'info' });
    // Log requests even though NODE_ENV is test, so the real pino-http output can be inspected.
    const log = createLogger({ ...cfg, NODE_ENV: 'development' }, sink);
    const app = createApp({ db: testDb(), cfg: { ...cfg, NODE_ENV: 'development' }, log });
    const token = signStaff(cfg, { id: 'usr-deoc', role: 'deoc_officer', jurisdictionType: 'district', jurisdictionId: 'dist-puri' }).token;

    await request(app).get('/api/v1/alerts').set('Authorization', `Bearer ${token}`).set('X-Device-Id', '6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f');

    const all = lines.join('\n');
    expect(all).toContain('/api/v1/alerts');
    expect(all).not.toContain(token);
    expect(all).not.toContain('6f1c2d3e-4b5a-4c6d-8e7f-9a0b1c2d3e4f');
    expect(all).toContain('[redacted]');
  });
});
