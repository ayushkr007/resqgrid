import { describe, expect, it } from 'vitest';
import express, { Router } from 'express';
import request from 'supertest';
import { pino } from 'pino';
import jwt from 'jsonwebtoken';
import { EnvelopeErr, SEED } from '@resqgrid/contracts';
import { fixtures } from '@resqgrid/contracts/fixtures';
import { authenticate } from '../src/middleware/auth';
import { errorHandler, notFound } from '../src/middleware/error';
import { register, type AppContext } from '../src/http/register';
import { signCitizen, signGuest, signStaff, staffLifetimeMs, verifyToken } from '../src/services/tokens';
import { DEVICE_A, DEVICE_B, testConfig, testDb } from './helpers';

const cfg = testConfig();
const ctx: AppContext = { db: testDb(), cfg, log: pino({ level: 'silent' }) };

// A small app with real contract routes and stub handlers, to exercise auth + roles + validation.
const app = express();
app.use(express.json());
app.use(authenticate(cfg, ctx.db));
const v1 = Router();
register(v1, ctx, 'mySos', () => []); // auth: device
register(v1, ctx, 'citizenMe', () => fixtures.citizenMe); // auth: citizen
register(v1, ctx, 'listSos', ({ query }) => (query.jurisdictionId === SEED.district ? [] : [])); // staff, control roles
register(v1, ctx, 'citizenOtp', ({ body }) => ({ ...fixtures.citizenOtp, otpRequestId: body.phone })); // public + body
register(v1, ctx, 'getAlert', () => ({ ...fixtures.getAlert, severity: 'apocalyptic' }) as never); // broken response
app.use('/api/v1', v1);
app.use(notFound);
app.use(errorHandler(ctx.log));

const staff = (role: 'deoc_officer' | 'volunteer') =>
  signStaff(cfg, {
    id: role === 'volunteer' ? SEED.users.volunteer : SEED.users.deoc,
    role,
    jurisdictionType: role === 'volunteer' ? 'village' : 'district',
    jurisdictionId: role === 'volunteer' ? SEED.villageA : SEED.district,
  }).token;

const code = (res: request.Response) => EnvelopeErr.parse(res.body).error.code;

describe('tokens', () => {
  it('round-trips each kind of claim', () => {
    expect(verifyToken(cfg, staff('deoc_officer'))).toMatchObject({ kind: 'staff', role: 'deoc_officer', jType: 'district' });
    expect(verifyToken(cfg, signCitizen(cfg, SEED.citizen, DEVICE_A).token)).toMatchObject({ kind: 'citizen', deviceId: DEVICE_A });
    expect(verifyToken(cfg, signGuest(cfg, DEVICE_A, SEED.villageA).token)).toMatchObject({ kind: 'guest', villageId: SEED.villageA });
  });
  it('field roles get days, control roles get hours', () => {
    expect(staffLifetimeMs(cfg, 'volunteer')).toBe(7 * 24 * 3_600_000);
    expect(staffLifetimeMs(cfg, 'deoc_officer')).toBe(12 * 3_600_000);
  });
  it('rejects expired, wrong-secret and wrong-shape tokens', () => {
    const expired = jwt.sign({ kind: 'citizen', sub: 'x', deviceId: DEVICE_A, exp: Math.floor(Date.now() / 1000) - 10 }, cfg.JWT_SECRET);
    expect(() => verifyToken(cfg, expired)).toThrow(/expired/);
    expect(() => verifyToken(cfg, jwt.sign({ kind: 'staff' }, 'other-secret'))).toThrow();
    expect(() => verifyToken(cfg, jwt.sign({ kind: 'staff', sub: 'x' }, cfg.JWT_SECRET))).toThrow(/Invalid/);
  });
});

describe('authenticate + route auth', () => {
  it('no token on a device route → 401 AUTH', async () => {
    const res = await request(app).get('/api/v1/sos/mine');
    expect(res.status).toBe(401);
    expect(code(res)).toBe('AUTH');
  });

  it('citizen token with matching X-Device-Id is accepted', async () => {
    const { token } = signCitizen(cfg, SEED.citizen, DEVICE_A);
    const res = await request(app).get('/api/v1/citizen/me').set('Authorization', `Bearer ${token}`).set('X-Device-Id', DEVICE_A);
    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(SEED.citizen);
  });

  it('citizen token from another device → 401 AUTH', async () => {
    const { token } = signCitizen(cfg, SEED.citizen, DEVICE_A);
    const res = await request(app).get('/api/v1/citizen/me').set('Authorization', `Bearer ${token}`).set('X-Device-Id', DEVICE_B);
    expect(res.status).toBe(401);
    expect(code(res)).toBe('AUTH');
  });

  it('guest token on a citizen-only route → 403 FORBIDDEN', async () => {
    const { token } = signGuest(cfg, DEVICE_A, SEED.villageA);
    const res = await request(app).get('/api/v1/citizen/me').set('Authorization', `Bearer ${token}`).set('X-Device-Id', DEVICE_A);
    expect(res.status).toBe(403);
    expect(code(res)).toBe('FORBIDDEN');
  });

  it('staff with an allowed role is accepted', async () => {
    const res = await request(app).get(`/api/v1/sos?jurisdictionId=${SEED.district}`).set('Authorization', `Bearer ${staff('deoc_officer')}`);
    expect(res.status).toBe(200);
  });

  it('staff with a role not in route.roles → 403 FORBIDDEN', async () => {
    const res = await request(app).get(`/api/v1/sos?jurisdictionId=${SEED.district}`).set('Authorization', `Bearer ${staff('volunteer')}`);
    expect(res.status).toBe(403);
    expect(code(res)).toBe('FORBIDDEN');
  });

  it('staff token on a device-only route → 403 FORBIDDEN', async () => {
    const res = await request(app).get('/api/v1/sos/mine').set('Authorization', `Bearer ${staff('deoc_officer')}`);
    expect(res.status).toBe(403);
  });
});

describe('register() validation and response check', () => {
  it('bad body → 400 VALIDATION with field messages', async () => {
    const res = await request(app).post('/api/v1/auth/citizen/otp').send({ phone: '12345', lang: 'xx' });
    expect(res.status).toBe(400);
    const e = EnvelopeErr.parse(res.body).error;
    expect(e.code).toBe('VALIDATION');
    expect(e.fields).toMatchObject({ phone: 'Enter a 10-digit mobile number' });
    expect(e.fields?.lang).toBeDefined();
  });

  it('valid body reaches the handler parsed', async () => {
    const res = await request(app).post('/api/v1/auth/citizen/otp').send({ phone: '9000000002', lang: 'or' });
    expect(res.status).toBe(200);
    expect(res.body.data.otpRequestId).toBe('9000000002');
  });

  it('missing required query → 400 VALIDATION', async () => {
    const res = await request(app).get('/api/v1/sos').set('Authorization', `Bearer ${staff('deoc_officer')}`);
    expect(res.status).toBe(400);
  });

  it('a handler returning a non-contract shape → 500 SERVER (outside production)', async () => {
    const res = await request(app).get('/api/v1/alerts/x').set('Authorization', `Bearer ${staff('deoc_officer')}`);
    expect(res.status).toBe(500);
    expect(code(res)).toBe('SERVER');
  });
});
