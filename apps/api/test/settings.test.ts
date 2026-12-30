import request from 'supertest';
import { describe, expect, it } from 'vitest';
import type { PrismaClient } from '@a1/core/db';
import { parseEnv } from '@a1/core/env';
import { createApp } from '../src/app';
import type { Auth } from '../src/auth';
import type { AppDeps } from '../src/deps';

const env = parseEnv({
  DATABASE_URL: 'mysql://u:p@127.0.0.1:3306/a1360_test',
  BETTER_AUTH_SECRET: 'x'.repeat(32),
  CRON_SECRET: 'cron-secret-for-tests-only-123',
  APP_URL: 'http://localhost:3360',
});
const NOW = new Date('2026-12-30T08:00:00Z');

/**
 * An app whose only user ([Staff 1]) is signed in and holds `codes`.
 * Just enough database for the session check; anything else throws, so a
 * route that reaches the database where it should not fails the test.
 */
function signedInApp(codes: string[] | null) {
  const db = {
    session: {
      findUnique: async () => ({ createdAt: NOW, lastActivityAt: NOW }),
      update: async () => ({}),
      deleteMany: async () => ({ count: 0 }),
    },
    user: {
      findUnique: async () => ({
        id: 'u1',
        name: '[Staff 1]',
        email: 'staff1@example.test',
        profile: { isActive: true, mustChangePassword: false, title: null },
        roles: [{ role: { id: 1, name: 'Test role' } }],
      }),
    },
    rolePermission: {
      findMany: async () => (codes ?? []).map((code) => ({ scope: 'ALL', permission: { code } })),
    },
  } as unknown as PrismaClient;
  const session = codes === null ? null : { session: { id: 's1' }, user: { id: 'u1' } };
  const auth = {
    api: { getSession: async () => session },
    handler: async () => new Response(null, { status: 404 }),
  } as unknown as Auth;
  const deps: AppDeps = { env, db, auth, sendMail: async () => {}, now: () => NOW };
  return createApp(deps);
}

describe('settings routes', () => {
  it('need a session', async () => {
    const app = signedInApp(null);
    for (const path of ['/company', '/policy', '/service-types', '/status-options', '/numbering']) {
      expect((await request(app).get(`/api/v1/settings${path}`)).status).toBe(401);
    }
  });

  it('need the permission, not a role name', async () => {
    const app = signedInApp(['view_dashboard']);
    expect((await request(app).get('/api/v1/settings/policy')).status).toBe(403);
    expect((await request(app).get('/api/v1/settings/service-types')).status).toBe(403);
    const res = await request(app)
      .patch('/api/v1/settings/numbering/ticket')
      .set('origin', env.APP_URL)
      .send({ prefix: 'TCK', includeYear: false, digits: 4, nextNumber: 1, resetsYearly: false });
    expect(res.status).toBe(403);
  });

  it('refuse a time as the grace period before touching the database', async () => {
    const res = await request(signedInApp(['manage_company_details']))
      .patch('/api/v1/settings/policy')
      .set('origin', env.APP_URL)
      .send({ values: { attendance_late_after_minutes: '8:30' }, reason: 'Testing the check' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid_input');
    expect(res.body.error.fields['values.attendance_late_after_minutes']).toContain('MINUTES');
  });

  it('refuse a policy change without a reason', async () => {
    const res = await request(signedInApp(['manage_company_details']))
      .patch('/api/v1/settings/policy')
      .set('origin', env.APP_URL)
      .send({ values: { attendance_late_after_minutes: '15' } });
    expect(res.status).toBe(400);
    expect(res.body.error.fields).toHaveProperty('reason');
  });

  it('answer 404 for ids that are not numbers', async () => {
    const res = await request(signedInApp(['manage_service_types'])).get('/api/v1/settings/service-types/abc');
    expect(res.status).toBe(404);
  });
});
