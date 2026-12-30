import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { can, sessionState, type PermissionCode } from '@a1/core/auth';
import { audit } from '@a1/core/audit';
import { loadCurrentUser, type CurrentUser } from '@a1/core/services';
import type { AppDeps } from '../deps';
import { HttpError, forbidden, unauthorized } from '../lib/http-error';
import { requestMeta, toFetchHeaders } from '../lib/request-meta';

declare module 'express-serve-static-core' {
  interface Request {
    user?: CurrentUser;
    sessionId?: string;
  }
}

/** Activity is written at most once a minute, so reads stay cheap. */
const ACTIVITY_WRITE_EVERY_MS = 60 * 1000;

/**
 * Needs a valid session. Ends it (and answers 401 `session_expired`) when it
 * is past 8 h or has been idle for 30 min, or when the account was
 * deactivated. Unless `allowPasswordChange` is set, a user who must change
 * their password gets 403 `must_change_password` until they do.
 */
export function requireSession(deps: AppDeps, options: { allowPasswordChange?: boolean } = {}): RequestHandler {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const result = await deps.auth.api.getSession({ headers: toFetchHeaders(req) });
      if (!result) throw unauthorized();

      const now = deps.now();
      const row = await deps.db.session.findUnique({
        where: { id: result.session.id },
        select: { createdAt: true, lastActivityAt: true },
      });
      if (!row) throw unauthorized();

      const state = sessionState(row, now);
      if (state !== 'ok') {
        await deps.db.session.deleteMany({ where: { id: result.session.id } });
        await audit(deps.db, {
          action: 'auth.session_expired',
          actorId: result.user.id,
          targetType: 'user',
          targetId: result.user.id,
          summary: state === 'idle' ? 'Signed out after 30 minutes idle' : 'Signed out after 8 hours',
          ...requestMeta(req),
        });
        throw new HttpError(401, 'session_expired', 'Your session ended. Please sign in again.');
      }

      const user = await loadCurrentUser(deps.db, result.user.id);
      if (!user || !user.isActive) {
        await deps.db.session.deleteMany({ where: { userId: result.user.id } });
        throw unauthorized();
      }
      if (user.mustChangePassword && !options.allowPasswordChange) {
        throw new HttpError(403, 'must_change_password', 'Please choose a new password first.');
      }

      if (now.getTime() - row.lastActivityAt.getTime() >= ACTIVITY_WRITE_EVERY_MS) {
        await deps.db.session.update({ where: { id: result.session.id }, data: { lastActivityAt: now } });
      }

      req.user = user;
      req.sessionId = result.session.id;
      next();
    } catch (error) {
      next(error);
    }
  };
}

/** Needs the permission at any scope. Always use after requireSession. */
export function requirePermission(code: PermissionCode): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (!can(req.user.permissions, code)) return next(forbidden());
    next();
  };
}
