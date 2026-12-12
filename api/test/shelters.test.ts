import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { SEED, routes } from '@resqgrid/contracts';
import { createApp } from '../src/app';
import { testConfig, testDb } from './helpers';

const BASE = '/api/v1';

describe('shelters (read, public)', () => {
  const db = testDb();
  const app = createApp({ db, cfg: testConfig() });

  it('lists shelters for a village without login, with computed status and manager', async () => {
    const res = await request(app).get(`${BASE}/shelters?villageId=${SEED.villageA}`);
    expect(res.status).toBe(200);
    const list = routes.listShelters.res.parse(res.body.data);
    expect(list).toHaveLength(1);
    expect(list[0]!.id).toBe(SEED.shelterA);
    expect(list[0]!.status).toBe('ready'); // seeded: occupancy 0, verified 30 min ago
    expect(list[0]!.managerName).not.toBeNull();
  });

  it('returns an empty list for a village with no shelter', async () => {
    const res = await request(app).get(`${BASE}/shelters?villageId=${SEED.villageB}`);
    expect(routes.listShelters.res.parse(res.body.data)).toEqual([]);
  });

  it('shows stale when not verified for over 2 hours', async () => {
    db.prepare('UPDATE shelters SET last_verified_at = ?, occupancy = 50 WHERE id = ?').run(Date.now() - 3 * 3_600_000, SEED.shelterA);
    const res = await request(app).get(`${BASE}/shelters/${SEED.shelterA}`);
    expect(routes.getShelter.res.parse(res.body.data).status).toBe('stale');
  });

  it('unknown shelter → 404 NOT_FOUND', async () => {
    const res = await request(app).get(`${BASE}/shelters/nope`);
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
