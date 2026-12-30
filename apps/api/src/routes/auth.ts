import { Router } from 'express';
import { z } from 'zod';
import { audit } from '@a1/core/audit';
import { recordFailedSignIn, recordSuccessfulSignIn, signInGate } from '@a1/core/services';
import type { AppDeps } from '../deps';
import { HttpError } from '../lib/http-error';
import { forwardCookies } from '../lib/forward-cookies';
import { requestMeta, toFetchHeaders } from '../lib/request-meta';
import { parseBody } from '../lib/validate';
import { createLimiter, rateLimit } from '../middleware/rate-limit';

const signInBody = z.object({
  email: z.email('Enter a valid email address.').max(191),
  password: z.string().min(1, 'Enter your password.').max(256),
});

/** Same message whether the email is unknown or the password is wrong. */
const WRONG_DETAILS = () => new HttpError(401, 'invalid_credentials', 'Email or password is wrong.');

const timeLabel = (date: Date) =>
  date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Monrovia' });

const FIFTEEN_MINUTES = 15 * 60 * 1000;

/** The email typed, lower-cased, for the per-account counter; null when there is none. */
const typedEmail = (req: { body?: unknown }): string | null => {
  const email = (req.body as { email?: unknown } | undefined)?.email;
  return typeof email === 'string' && email.length > 0 && email.length <= 191 ? `email:${email.trim().toLowerCase()}` : null;
};

export function authRoutes(deps: AppDeps): Router {
  const router = Router();

  // Per IP and per account, on top of the 5-wrong-passwords lockout: slows
  // guessing across many accounts and keeps one account from being hammered.
  const signInLimit = rateLimit(
    [
      { limiter: createLimiter({ limit: 20, windowMs: FIFTEEN_MINUTES, now: deps.now }), key: (req) => `ip:${req.ip ?? 'unknown'}` },
      { limiter: createLimiter({ limit: 10, windowMs: FIFTEEN_MINUTES, now: deps.now }), key: typedEmail },
    ],
    'Too many sign-in attempts. Wait a few minutes and try again.',
  );

  router.post('/sign-in', signInLimit, async (req, res) => {
    const { email, password } = parseBody(signInBody, req.body);
    const meta = requestMeta(req);
    const now = deps.now();
    const gate = await signInGate(deps.db, email, now);

    if (gate.kind === 'locked') {
      throw new HttpError(423, 'locked', `Too many wrong passwords. Try again after ${timeLabel(gate.lockedUntil)}.`, undefined, {
        lockedUntil: gate.lockedUntil.toISOString(),
      });
    }
    if (gate.kind === 'unknown' || gate.kind === 'inactive') {
      await audit(deps.db, {
        action: 'auth.sign_in_failed',
        actorId: gate.kind === 'inactive' ? gate.userId : null,
        summary: gate.kind === 'inactive' ? 'Sign-in refused: account is deactivated' : 'Sign-in failed: unknown email',
        ...meta,
      });
      throw WRONG_DETAILS();
    }

    let response: Response;
    try {
      response = await deps.auth.api.signInEmail({
        body: { email, password },
        headers: toFetchHeaders(req),
        asResponse: true,
      });
    } catch {
      response = new Response(null, { status: 401 });
    }

    if (!response.ok) {
      const lockedUntil = await recordFailedSignIn(deps.db, gate.userId, now);
      await audit(deps.db, {
        action: 'auth.sign_in_failed',
        actorId: gate.userId,
        targetType: 'user',
        targetId: gate.userId,
        summary: 'Sign-in failed: wrong password',
        ...meta,
      });
      if (lockedUntil) {
        await audit(deps.db, {
          action: 'auth.locked',
          actorId: gate.userId,
          targetType: 'user',
          targetId: gate.userId,
          summary: 'Account locked for 15 minutes after 5 wrong passwords',
          ...meta,
        });
        throw new HttpError(423, 'locked', `Too many wrong passwords. Try again after ${timeLabel(lockedUntil)}.`, undefined, {
          lockedUntil: lockedUntil.toISOString(),
        });
      }
      throw WRONG_DETAILS();
    }

    await recordSuccessfulSignIn(deps.db, gate.userId, now);
    await audit(deps.db, {
      action: 'auth.sign_in',
      actorId: gate.userId,
      targetType: 'user',
      targetId: gate.userId,
      summary: 'Signed in',
      ...meta,
    });
    const profile = await deps.db.userProfile.findUnique({
      where: { userId: gate.userId },
      select: { mustChangePassword: true },
    });
    forwardCookies(response, res);
    res.json({ ok: true, mustChangePassword: profile?.mustChangePassword ?? true });
  });

  router.post('/sign-out', async (req, res) => {
    const headers = toFetchHeaders(req);
    const current = await deps.auth.api.getSession({ headers }).catch(() => null);
    const response = await deps.auth.api.signOut({ headers, asResponse: true }).catch(() => null);
    if (response) forwardCookies(response, res);
    if (current) {
      await audit(deps.db, {
        action: 'auth.sign_out',
        actorId: current.user.id,
        targetType: 'user',
        targetId: current.user.id,
        summary: 'Signed out',
        ...requestMeta(req),
      });
    }
    res.json({ ok: true });
  });

  return router;
}
