import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { env, signedInApp as fakeApp } from './helpers';

const signedInApp = (codes: string[] | null) => fakeApp(codes).app;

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
