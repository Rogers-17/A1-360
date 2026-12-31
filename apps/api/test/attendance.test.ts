import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { env, signedInApp } from './helpers';

/** Every attendance route, with the permission it needs. */
const ROUTES: { method: 'get' | 'post' | 'patch' | 'delete'; path: string; needs: string }[] = [
  { method: 'post', path: '/api/v1/attendance/check-in', needs: 'clock_in_out' },
  { method: 'patch', path: '/api/v1/attendance/scans/1/late-reason', needs: 'clock_in_out' },
  { method: 'get', path: '/api/v1/attendance/me', needs: 'clock_in_out' },
  { method: 'post', path: '/api/v1/attendance/me/corrections', needs: 'clock_in_out' },
  { method: 'post', path: '/api/v1/attendance/me/corrections/day', needs: 'clock_in_out' },
  { method: 'post', path: '/api/v1/attendance/me/phone-request', needs: 'clock_in_out' },
  { method: 'get', path: '/api/v1/attendance/today', needs: 'view_attendance_records' },
  { method: 'get', path: '/api/v1/attendance/month', needs: 'view_attendance_records' },
  { method: 'get', path: '/api/v1/employees/1/attendance', needs: 'view_attendance_records' },
  { method: 'get', path: '/api/v1/attendance/month.csv', needs: 'view_attendance_reports' },
  { method: 'get', path: '/api/v1/attendance/register.csv', needs: 'view_attendance_reports' },
  { method: 'get', path: '/api/v1/attendance/corrections', needs: 'correct_attendance' },
  { method: 'post', path: '/api/v1/attendance/corrections', needs: 'correct_attendance' },
  { method: 'post', path: '/api/v1/attendance/corrections/day', needs: 'correct_attendance' },
  { method: 'post', path: '/api/v1/attendance/corrections/1/approve', needs: 'correct_attendance' },
  { method: 'post', path: '/api/v1/attendance/corrections/1/reject', needs: 'correct_attendance' },
  { method: 'get', path: '/api/v1/attendance/holidays', needs: 'view_attendance_records or manage_leave_types' },
  { method: 'post', path: '/api/v1/attendance/holidays', needs: 'manage_leave_types' },
  { method: 'delete', path: '/api/v1/attendance/holidays/2026-12-25', needs: 'manage_leave_types' },
  { method: 'get', path: '/api/v1/attendance/codes/overview', needs: 'manage_attendance_codes' },
  { method: 'post', path: '/api/v1/attendance/screens', needs: 'manage_attendance_codes' },
  { method: 'patch', path: '/api/v1/attendance/screens/1', needs: 'manage_attendance_codes' },
  { method: 'post', path: '/api/v1/attendance/screens/1/pairing-link', needs: 'manage_attendance_codes' },
  { method: 'post', path: '/api/v1/attendance/screens/1/unpair', needs: 'manage_attendance_codes' },
  { method: 'post', path: '/api/v1/attendance/printed-codes', needs: 'manage_attendance_codes' },
  { method: 'post', path: '/api/v1/attendance/printed-codes/1/stop', needs: 'manage_attendance_codes' },
  { method: 'get', path: '/api/v1/attendance/printed-codes/1/sheet', needs: 'manage_attendance_codes' },
  { method: 'post', path: '/api/v1/attendance/phone-requests/1/move', needs: 'manage_attendance_codes' },
  { method: 'post', path: '/api/v1/attendance/phone-requests/1/decline', needs: 'manage_attendance_codes' },
  { method: 'patch', path: '/api/v1/attendance/emails/check_in', needs: 'manage_attendance_codes' },
  { method: 'post', path: '/api/v1/attendance/emails/absence/test', needs: 'manage_attendance_codes' },
];

describe('attendance routes', () => {
  it('all need a session', async () => {
    const { app } = signedInApp(null);
    for (const route of ROUTES) {
      const res = await request(app)[route.method](route.path).set('origin', env.APP_URL).send({});
      expect(res.status, `${route.method} ${route.path}`).toBe(401);
    }
  });

  it('need the permission code, and every refusal is in the audit log', async () => {
    const { app, audits } = signedInApp(['view_dashboard']);
    for (const route of ROUTES) {
      const res = await request(app)[route.method](route.path).set('origin', env.APP_URL).send({});
      expect(res.status, `${route.method} ${route.path}`).toBe(403);
      expect(res.body.error.code).toBe('forbidden');
    }
    expect(audits).toHaveLength(ROUTES.length);
    expect(audits.find((a) => a.targetId === '/api/v1/attendance/holidays')?.summary).toContain('needs view_attendance_records or manage_leave_types');
  });

  it('check a check-in body before touching the database', async () => {
    const { app } = signedInApp(['clock_in_out']);
    const res = await request(app).post('/api/v1/attendance/check-in').set('origin', env.APP_URL).send({ code: '', requestId: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid_input');
    expect(Object.keys(res.body.error.fields)).toEqual(expect.arrayContaining(['code', 'requestId']));
  });
});

describe('door screen routes', () => {
  it('give no code to a screen that is not paired', async () => {
    const { app } = signedInApp(null);
    const res = await request(app).get('/api/v1/door/code');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('screen_not_paired');
    expect(res.headers['cache-control']).toContain('no-store');
  });

  it('refuse a staff card from a tablet that is not paired, after checking the body', async () => {
    const { app } = signedInApp(null);
    const empty = await request(app).post('/api/v1/door/card-scan').set('origin', env.APP_URL).send({ code: '' });
    expect(empty.status).toBe(400);
    const res = await request(app).post('/api/v1/door/card-scan').set('origin', env.APP_URL).send({ code: 's1.A1-001.1.aaaaaaaaaaaaaaaaaaaaaa' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('screen_not_paired');
  });

  it('refuse a card scan from another site', async () => {
    const { app } = signedInApp(null);
    const res = await request(app).post('/api/v1/door/card-scan').set('origin', 'https://evil.example').send({ code: 'x' });
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('bad_origin');
  });

  it('refuse a malformed pairing token', async () => {
    const { app } = signedInApp(null);
    const res = await request(app).post('/api/v1/door/pair').set('origin', env.APP_URL).send({ token: 'short' });
    expect(res.status).toBe(400);
  });
});

describe('attendance email routes', () => {
  it('know only the two emails, and check the template before saving', async () => {
    const { app } = signedInApp(['manage_attendance_codes']);
    expect((await request(app).patch('/api/v1/attendance/emails/payslip').set('origin', env.APP_URL).send({ subject: 'Hello', body: 'Hello there' })).status).toBe(404);
    const res = await request(app).patch('/api/v1/attendance/emails/check_in').set('origin', env.APP_URL).send({ enabled: true, subject: 'Two\nlines', body: 'short' });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.error.fields)).toEqual(expect.arrayContaining(['subject', 'body']));
  });
});

describe('GET /api/cron/attendance-absent', () => {
  it('needs the cron secret', async () => {
    const { app } = signedInApp(null);
    expect((await request(app).get('/api/cron/attendance-absent')).status).toBe(401);
    expect((await request(app).get('/api/cron/attendance-absent').set('x-a1-cron-secret', 'wrong')).status).toBe(401);
  });

  it('sends nothing while the email is switched off', async () => {
    const { app } = signedInApp(null, { policySetting: { findUnique: async () => null } });
    const res = await request(app).get('/api/cron/attendance-absent').set('x-a1-cron-secret', env.CRON_SECRET);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ sent: 0, reason: 'off' });
  });
});
