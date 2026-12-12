import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { envelopeOk, EnvelopeErr, HealthRes } from '@resqgrid/contracts';
import { createApp } from '../src/app';
import { testConfig, testDb } from './helpers';

const app = createApp({ db: testDb(), cfg: testConfig() });

describe('GET /api/v1/health', () => {
  it('returns the ok envelope matching HealthRes', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    const body = envelopeOk(HealthRes).parse(res.body);
    expect(body.data).toEqual({ dbOk: true, lastMigration: '002_shelter_nudge.sql', demoMode: true });
  });
});

describe('errors', () => {
  it('unknown route → 404 NOT_FOUND envelope', async () => {
    const res = await request(app).get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(EnvelopeErr.parse(res.body).error.code).toBe('NOT_FOUND');
  });

  it('malformed JSON → 400 VALIDATION envelope', async () => {
    const res = await request(app).post('/api/v1/health').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(EnvelopeErr.parse(res.body).error.code).toBe('VALIDATION');
  });

  it('garbage token → 401 AUTH envelope, even on a public route', async () => {
    const res = await request(app).get('/api/v1/health').set('Authorization', 'Bearer not-a-jwt');
    expect(res.status).toBe(401);
    expect(EnvelopeErr.parse(res.body).error.code).toBe('AUTH');
  });
});
