import { Router } from 'express';
import { z } from 'zod';
import { checkNewPassword, PASSWORD_PROBLEM_TEXT } from '@a1/core/auth';
import { audit } from '@a1/core/audit';
import type { AppDeps } from '../deps';
import { HttpError } from '../lib/http-error';
import { forwardCookies } from '../lib/forward-cookies';
import { requestMeta, toFetchHeaders } from '../lib/request-meta';
import { parseBody } from '../lib/validate';
import { createLimiter, rateLimit } from '../middleware/rate-limit';
import { requireSession } from '../middleware/session';

const passwordBody = z.object({
  currentPassword: z.string().min(1, 'Enter your current password.').max(256),
  newPassword: z.string().min(1, 'Enter a new password.').max(256),
});

export function meRoutes(deps: AppDeps): Router {
  const router = Router();
  const session = requireSession(deps, { allowPasswordChange: true });
  const passwordLimit = rateLimit(
    [{ limiter: createLimiter({ limit: 10, windowMs: 15 * 60 * 1000, now: deps.now }), key: (req) => (req.user ? `user:${req.user.id}` : null) }],
    'Too many password attempts. Wait a few minutes and try again.',
  );

  /** The signed-in user: name, roles, permission map, home and sidebar. */
  router.get('/', session, (req, res) => {
    res.json({ user: req.user });
  });

  /** Change own password. Signs out every other device. */
  router.post('/password', session, passwordLimit, async (req, res) => {
    const user = req.user!;
    const { currentPassword, newPassword } = parseBody(passwordBody, req.body);
    const problem = checkNewPassword({ email: user.email, newPassword, currentPassword });
    if (problem) {
      throw new HttpError(400, 'invalid_input', PASSWORD_PROBLEM_TEXT[problem], { newPassword: PASSWORD_PROBLEM_TEXT[problem] });
    }

    let response: Response;
    try {
      response = await deps.auth.api.changePassword({
        body: { currentPassword, newPassword, revokeOtherSessions: true },
        headers: toFetchHeaders(req),
        asResponse: true,
      });
    } catch {
      response = new Response(null, { status: 400 });
    }
    if (!response.ok) {
      throw new HttpError(400, 'invalid_input', 'The current password is wrong.', {
        currentPassword: 'The current password is wrong.',
      });
    }

    await deps.db.userProfile.update({ where: { userId: user.id }, data: { mustChangePassword: false } });
    await audit(deps.db, {
      action: 'auth.password_changed',
      actorId: user.id,
      targetType: 'user',
      targetId: user.id,
      summary: 'Changed own password; other devices signed out',
      ...requestMeta(req),
    });
    forwardCookies(response, res);
    res.json({ ok: true });
  });

  return router;
}
