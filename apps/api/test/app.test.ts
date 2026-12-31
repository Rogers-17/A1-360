import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { PrismaClient } from '@a1/core/db';
import { parseEnv } from '@a1/core/env';
import { createApp, trustProxySetting, type AppOptions } from '../src/app';
import type { Auth } from '../src/auth';
import type { AppDeps } from '../src/deps';
import { secretMatches } from '../src/routes/cron';

const envSource = {
  DATABASE_URL: 'mysql://u:p@127.0.0.1:3306/a1360_test',
  BETTER_AUTH_SECRET: 'x'.repeat(32),
  CRON_SECRET: 'cron-secret-for-tests-only-123',
  ATTENDANCE_QR_SECRET: 'qr-secret-for-tests-only-0123456789abcdef',
  APP_URL: 'http://localhost:3360',
};
const env = parseEnv(envSource);

/** An app with no database: just enough fakes for the routes under test. */
function testApp(options: { dbUp?: boolean; web?: AppOptions['web'] } = {}) {
  const db = {
    $queryRaw: async () => {
      if (options.dbUp === false) throw new Error('down');
      return [{ 1: 1 }];
    },
  } as unknown as PrismaClient;
  const auth = { api: { getSession: async () => null }, handler: async () => new Response(null, { status: 404 }) } as unknown as Auth;
  const deps: AppDeps = { env, db, auth, sendMail: async () => {}, now: () => new Date('2026-12-30T08:00:00Z') };
  return createApp(deps, { web: options.web });
}

describe('GET /api/cron/health', () => {
  it('answers 401 without the secret', async () => {
    const res = await request(testApp()).get('/api/cron/health');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('unauthorized');
  });

  it('answers 401 with a wrong secret', async () => {
    const res = await request(testApp()).get('/api/cron/health').set('x-a1-cron-secret', 'wrong');
    expect(res.status).toBe(401);
  });

  it('answers 200 and db up with the secret', async () => {
    const res = await request(testApp()).get('/api/cron/health').set('x-a1-cron-secret', env.CRON_SECRET);
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ ok: true, db: 'up' });
  });

  it('answers 503 when the database is down', async () => {
    const res = await request(testApp({ dbUp: false })).get('/api/cron/health').set('x-a1-cron-secret', env.CRON_SECRET);
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ ok: false, db: 'down' });
  });

  it('compares secrets safely', () => {
    expect(secretMatches(undefined, 'abc')).toBe(false);
    expect(secretMatches('ab', 'abc')).toBe(false);
    expect(secretMatches('abc', 'abc')).toBe(true);
  });
});

describe('API basics', () => {
  it('needs a session for /api/v1/me and the audit log', async () => {
    const app = testApp();
    expect((await request(app).get('/api/v1/me')).status).toBe(401);
    expect((await request(app).get('/api/v1/audit')).status).toBe(401);
  });

  it('blocks writes from another origin', async () => {
    const res = await request(testApp())
      .post('/api/v1/auth/sign-in')
      .set('origin', 'https://evil.example')
      .send({ email: 'a@example.test', password: 'x' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('bad_origin');
  });

  it('validates the sign-in body', async () => {
    const res = await request(testApp()).post('/api/v1/auth/sign-in').set('origin', env.APP_URL).send({ email: 'nope' });
    expect(res.status).toBe(400);
    expect(res.body.error.fields).toHaveProperty('email');
    expect(res.body.error.fields).toHaveProperty('password');
  });

  it('only exposes allow-listed Better Auth paths', async () => {
    const res = await request(testApp()).post('/api/auth/sign-up/email').send({});
    expect(res.status).toBe(404);
  });

  it('uses the error shape for unknown routes', async () => {
    const res = await request(testApp()).get('/api/v1/nothing-here');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({ error: { code: 'not_found', message: 'Not found.' } });
  });
});

describe('TRUST_PROXY', () => {
  it('turns true, false and hop counts into what Express expects, and keeps address lists', () => {
    expect(trustProxySetting('true')).toBe(true);
    expect(trustProxySetting(' TRUE ')).toBe(true);
    expect(trustProxySetting('false')).toBe(false);
    expect(trustProxySetting('1')).toBe(1);
    expect(trustProxySetting('loopback, linklocal, uniquelocal')).toBe('loopback, linklocal, uniquelocal');
  });

  it('starts with TRUST_PROXY=true, as the Hostinger guide sets it', async () => {
    const app = createApp({ env: parseEnv({ ...envSource, TRUST_PROXY: 'true' }), db: {} as PrismaClient, auth: {} as Auth, sendMail: async () => {}, now: () => new Date() });
    expect((await request(app).get('/api/v1/health')).body).toEqual({ ok: true });
  });
});

describe('one app on one address', () => {
  const web: AppOptions['web'] = (req, res) => {
    res.setHeader('content-type', 'text/html');
    res.end(`page ${req.url}`);
  };

  it('sends every page to the web app, untouched by the API', async () => {
    const res = await request(testApp({ web })).get('/hr/attendance?date=2026-12-30');
    expect(res.status).toBe(200);
    expect(res.text).toBe('page /hr/attendance?date=2026-12-30');
    expect(res.headers['content-security-policy']).toBeUndefined();
  });

  it('keeps /api/ with the API, including its JSON 404', async () => {
    const health = await request(testApp({ web })).get('/api/v1/health');
    expect(health.body).toEqual({ ok: true });
    const missing = await request(testApp({ web })).get('/api/v1/nothing-here');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('not_found');
    expect((await request(testApp({ web })).get('/api')).status).toBe(404);
  });

  it('treats a page that only starts with "api" as a page', async () => {
    const res = await request(testApp({ web })).get('/apis');
    expect(res.text).toBe('page /apis');
  });
});
