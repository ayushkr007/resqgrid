import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app';
import { signCitizen, signStaff } from '../src/services/tokens';
import { DEVICE_A, testConfig, testDb } from './helpers';

// A phone can keep a valid token after the demo database is reset. Its account row is gone,
// so the API must answer 401 (log in again), not crash with a database error on every save.
describe('tokens for accounts that no longer exist', () => {
  const cfg = testConfig();
  const app = createApp({ db: testDb({ seed: true }), cfg });

  it('citizen token for a deleted citizen → 401 on /sync, so the phone keeps the SOS and asks for login', async () => {
    const token = signCitizen(cfg, 'cit-gone', DEVICE_A).token;
    const res = await request(app).post('/api/v1/sync')
      .set('Authorization', `Bearer ${token}`).set('X-Device-Id', DEVICE_A)
      .send({ items: [{ kind: 'sos.create', clientId: randomUUID(), payload: { clientId: randomUUID(), villageId: 'vil-arakhakuda', type: 'medical', peopleCount: 1, vulnerability: [] } }] });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('AUTH');
  });

  it('staff token for a deleted user → 401', async () => {
    const token = signStaff(cfg, { id: 'usr-gone', role: 'deoc_officer', jurisdictionType: 'district', jurisdictionId: 'dist-puri' }).token;
    const res = await request(app).get('/api/v1/alerts').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it('the seeded returning citizen still works', async () => {
    const token = signCitizen(cfg, 'cit-demo-1', DEVICE_A).token;
    const res = await request(app).get('/api/v1/citizen/me').set('Authorization', `Bearer ${token}`).set('X-Device-Id', DEVICE_A);
    expect(res.status).toBe(200);
  });
});
