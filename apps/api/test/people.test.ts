import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createLimiter } from '../src/middleware/rate-limit';
import { env, signedInApp } from './helpers';

const UUID = '11111111-2222-4333-8444-555555555555';

/** Every P2 and P3-record route, with the permission it needs (null: only a session; the service decides). */
const ROUTES: { method: 'get' | 'post' | 'patch' | 'put' | 'delete'; path: string; needs: string | null }[] = [
  { method: 'get', path: '/api/v1/users', needs: 'manage_users' },
  { method: 'post', path: '/api/v1/users', needs: 'manage_users' },
  { method: 'get', path: `/api/v1/users/${UUID}`, needs: 'manage_users' },
  { method: 'patch', path: `/api/v1/users/${UUID}`, needs: 'manage_users' },
  { method: 'post', path: `/api/v1/users/${UUID}/deactivate`, needs: 'manage_users' },
  { method: 'post', path: `/api/v1/users/${UUID}/reactivate`, needs: 'manage_users' },
  { method: 'post', path: `/api/v1/users/${UUID}/temporary-password`, needs: 'manage_users' },
  { method: 'get', path: '/api/v1/roles', needs: 'manage_roles' },
  { method: 'post', path: '/api/v1/roles', needs: 'manage_roles' },
  { method: 'get', path: '/api/v1/roles/1', needs: 'manage_roles' },
  { method: 'patch', path: '/api/v1/roles/1', needs: 'manage_roles' },
  { method: 'get', path: '/api/v1/permissions', needs: 'manage_roles' },
  { method: 'get', path: '/api/v1/people/options', needs: 'manage_users or manage_employees' },
  { method: 'get', path: '/api/v1/employees', needs: 'view_employees' },
  { method: 'post', path: '/api/v1/employees', needs: 'manage_employees' },
  { method: 'get', path: '/api/v1/employees/1', needs: 'view_employees' },
  { method: 'patch', path: '/api/v1/employees/1', needs: 'manage_employees' },
  { method: 'post', path: '/api/v1/employees/1/end', needs: 'manage_employees' },
  { method: 'post', path: '/api/v1/employees/1/reinstate', needs: 'manage_employees' },
  { method: 'get', path: '/api/v1/departments', needs: 'view_employees or manage_employees' },
  { method: 'post', path: '/api/v1/departments', needs: 'manage_employees' },
  { method: 'get', path: '/api/v1/departments/1', needs: 'manage_employees' },
  { method: 'patch', path: '/api/v1/departments/1', needs: 'manage_employees' },
  { method: 'get', path: '/api/v1/profile', needs: null },
  { method: 'patch', path: '/api/v1/profile', needs: null },
  { method: 'put', path: '/api/v1/profile/photo', needs: null },
  { method: 'delete', path: '/api/v1/profile/photo', needs: null },
  { method: 'get', path: '/api/v1/profile/security', needs: null },
  { method: 'get', path: '/api/v1/profile/activity', needs: null },
  { method: 'get', path: `/api/v1/people/${UUID}/photo`, needs: null },
  // P3: the fuller staff record
  { method: 'patch', path: '/api/v1/employees/1/contract', needs: 'manage_employees' },
  { method: 'get', path: '/api/v1/employees/1/pay', needs: 'manage_employees' },
  { method: 'put', path: '/api/v1/employees/1/pay', needs: 'manage_employees' },
  { method: 'get', path: '/api/v1/employees/1/documents', needs: null },
  { method: 'post', path: '/api/v1/employees/1/documents', needs: null },
  { method: 'get', path: '/api/v1/employees/1/documents/1/file', needs: null },
  { method: 'delete', path: '/api/v1/employees/1/documents/1', needs: 'manage_employees' },
];

describe('people routes', () => {
  it('all need a session', async () => {
    const { app } = signedInApp(null);
    for (const route of ROUTES) {
      const res = await request(app)[route.method](route.path).set('origin', env.APP_URL).send({});
      expect(res.status, `${route.method} ${route.path}`).toBe(401);
    }
  });

  it('need the permission code, and every refusal is in the audit log', async () => {
    const guarded = ROUTES.filter((r) => r.needs);
    const { app, audits } = signedInApp(['view_dashboard']);
    for (const route of guarded) {
      const res = await request(app)[route.method](route.path).set('origin', env.APP_URL).send({});
      expect(res.status, `${route.method} ${route.path}`).toBe(403);
      expect(res.body.error.code).toBe('forbidden');
    }
    expect(audits).toHaveLength(guarded.length);
    expect(audits.every((a) => a.action === 'access.refused')).toBe(true);
    expect(audits[0]?.summary).toBe('Refused GET /api/v1/users: needs manage_users');
    expect(audits.find((a) => a.targetId === '/api/v1/people/options')?.summary).toContain('needs manage_users or manage_employees');
  });

  it('keep unknown paths a 404, not a sign-in prompt', async () => {
    const { app } = signedInApp(null);
    expect((await request(app).get('/api/v1/nothing-here')).status).toBe(404);
  });

  it('answer 404 for malformed ids before touching the database', async () => {
    const { app } = signedInApp(['manage_users', 'view_employees']);
    expect((await request(app).get('/api/v1/users/not-a-user-id')).status).toBe(404);
    expect((await request(app).get('/api/v1/employees/abc')).status).toBe(404);
    expect((await request(app).get('/api/v1/people/../photo')).status).toBe(404);
  });

  it('validate before the database: a reason is required, and onboarding needs a staff record', async () => {
    const { app } = signedInApp(['manage_users', 'manage_employees']);
    const deactivate = await request(app).post(`/api/v1/users/${UUID}/deactivate`).set('origin', env.APP_URL).send({ reason: '' });
    expect(deactivate.status).toBe(400);
    expect(deactivate.body.error.fields).toHaveProperty('reason');

    const onboard = await request(app)
      .post('/api/v1/employees')
      .set('origin', env.APP_URL)
      .send({ name: '[Technician 3]', email: 'tech3@example.test', roleIds: [1] });
    expect(onboard.status).toBe(400);
    expect(onboard.body.error.fields).toHaveProperty(['employee.staffId']);
  });

  it('refuse a photo over 8 MB with 413', async () => {
    const { app } = signedInApp([]);
    const res = await request(app)
      .put('/api/v1/profile/photo')
      .set('origin', env.APP_URL)
      .set('content-type', 'image/jpeg')
      .send(Buffer.alloc(8 * 1024 * 1024 + 1));
    expect(res.status).toBe(413);
    expect(res.body.error.code).toBe('too_large');
  });

  it('refuse a document over 10 MB with 413, and a bad type or title with 400', async () => {
    const { app } = signedInApp([]);
    const big = await request(app)
      .post('/api/v1/employees/1/documents?type=cv&title=CV')
      .set('origin', env.APP_URL)
      .set('content-type', 'application/pdf')
      .send(Buffer.alloc(10 * 1024 * 1024 + 1));
    expect(big.status).toBe(413);
    const badType = await request(app)
      .post('/api/v1/employees/1/documents?type=payslip&title=CV')
      .set('origin', env.APP_URL)
      .set('content-type', 'application/pdf')
      .send(Buffer.from('%PDF-1.4'));
    expect(badType.status).toBe(400);
    expect(badType.body.error.fields).toHaveProperty('type');
  });
});

describe('photos', () => {
  it('are sent from an uploads folder whose name starts with a dot', async () => {
    const base = await mkdtemp(path.join(os.tmpdir(), 'a1360-'));
    const uploads = path.join(base, '.uploads');
    const key = `photos/${UUID}.jpg`;
    try {
      await mkdir(path.join(uploads, 'photos'), { recursive: true });
      await writeFile(path.join(uploads, 'photos', `${UUID}.jpg`), Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
      const personalProfile = { findUnique: async () => ({ photoKey: key, photoUpdatedAt: new Date() }) };
      const { app } = signedInApp([], { personalProfile }, { UPLOADS_DIR: uploads });
      const res = await request(app).get(`/api/v1/people/${UUID}/photo`);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('image/jpeg');
      expect(res.headers['cache-control']).toBe('private, max-age=300');
    } finally {
      await rm(base, { recursive: true, force: true });
    }
  });
});

describe('rate limits', () => {
  it('count per key in a fixed window that ends on time', () => {
    let t = 0;
    const limiter = createLimiter({ limit: 2, windowMs: 60_000, now: () => new Date(t) });
    expect(limiter.hit('a').allowed).toBe(true);
    expect(limiter.hit('a').allowed).toBe(true);
    expect(limiter.hit('a')).toEqual({ allowed: false, retryAfterSeconds: 60 });
    expect(limiter.hit('b').allowed).toBe(true);
    t = 60_000;
    expect(limiter.hit('a').allowed).toBe(true);
  });

  it('slow down sign-in attempts for one email', async () => {
    const { app } = signedInApp(null);
    const attempt = () => request(app).post('/api/v1/auth/sign-in').set('origin', env.APP_URL).send({ email: 'guess@example.test' });
    for (let i = 0; i < 10; i++) expect((await attempt()).status).toBe(400);
    const blocked = await attempt();
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('too_many_attempts');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
  });
});
