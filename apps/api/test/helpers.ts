import type { PrismaClient } from '@a1/core/db';
import { parseEnv } from '@a1/core/env';
import { createApp } from '../src/app';
import type { Auth } from '../src/auth';
import type { AppDeps } from '../src/deps';

export const env = parseEnv({
  DATABASE_URL: 'mysql://u:p@127.0.0.1:3306/a1360_test',
  BETTER_AUTH_SECRET: 'x'.repeat(32),
  CRON_SECRET: 'cron-secret-for-tests-only-123',
  ATTENDANCE_QR_SECRET: 'qr-secret-for-tests-only-0123456789abcdef',
  APP_URL: 'http://localhost:3360',
});
export const NOW = new Date('2026-12-30T08:00:00Z');

/**
 * An app whose only user ([Staff 1]) is signed in and holds `codes` (null:
 * nobody is signed in). Just enough database for the session check, plus an
 * audit log you can read back; anything else throws, so a route that reaches
 * the database where it should not fails the test.
 */
export function signedInApp(codes: string[] | null, extraDb: Record<string, unknown> = {}, envOverrides: Partial<typeof env> = {}) {
  const audits: { action: string; summary: string; targetId?: string | null }[] = [];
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
      findMany: async () => (codes ?? []).map((code) => ({ scope: 'all', permission: { code } })),
    },
    auditEntry: {
      create: async ({ data }: { data: (typeof audits)[number] }) => {
        audits.push(data);
        return {};
      },
    },
    ...extraDb,
  } as unknown as PrismaClient;
  const session = codes === null ? null : { session: { id: 's1' }, user: { id: 'u1' } };
  const auth = {
    api: { getSession: async () => session },
    handler: async () => new Response(null, { status: 404 }),
  } as unknown as Auth;
  const deps: AppDeps = { env: { ...env, ...envOverrides }, db, auth, sendMail: async () => {}, now: () => NOW };
  return { app: createApp(deps), audits };
}
