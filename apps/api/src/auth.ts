import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { AUTH_RULES } from '@a1/core/auth';
import type { PrismaClient } from '@a1/core/db';
import type { Env } from '@a1/core/env';

/**
 * Better Auth: email + password, sessions stored in MySQL.
 * - No public sign-up: Admins create accounts.
 * - Sessions last 8 h from sign-in and are never extended (absolute limit);
 *   the 30 min idle limit is checked in middleware/session.ts.
 * - No cookie cache, so a revoked session stops working at once.
 */
export function createAuth(db: PrismaClient, env: Env) {
  return betterAuth({
    appName: 'A1 360',
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.APP_URL,
    basePath: '/api/auth',
    trustedOrigins: [env.APP_URL],
    database: prismaAdapter(db, { provider: 'mysql' }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: AUTH_RULES.minPasswordLength,
      maxPasswordLength: AUTH_RULES.maxPasswordLength,
    },
    session: {
      expiresIn: AUTH_RULES.sessionMaxAgeMs / 1000,
      disableSessionRefresh: true,
    },
    advanced: {
      cookiePrefix: 'a1360',
      useSecureCookies: env.APP_URL.startsWith('https://'),
      defaultCookieAttributes: { httpOnly: true, sameSite: 'lax' },
    },
    telemetry: { enabled: false },
  });
}

export type Auth = ReturnType<typeof createAuth>;

/**
 * Better Auth endpoints the browser may call directly. Sign-in, sign-out and
 * password change go through /api/v1/auth and /api/v1/me instead, so the
 * lockout, audit and forced-change rules always apply.
 */
export const PUBLIC_AUTH_PATHS = new Set(['/get-session', '/list-sessions', '/revoke-other-sessions']);
