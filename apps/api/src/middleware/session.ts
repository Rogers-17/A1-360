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

/**
 * Needs the permission at any scope (or, with a list, at least one of them).
 * Always use after requireSession. A refusal is written to the audit log
 * (Palm Nova's access.refused) with the path and the missing code.
 */
export function requirePermission(code: PermissionCode | ReadonlyArray<PermissionCode>): RequestHandler {
  const codes: ReadonlyArray<PermissionCode> = typeof code === 'string' ? [code] : code;
  return async (req, _res, next) => {
    if (!req.user) return next(unauthorized());
    if (codes.some((c) => can(req.user!.permissions, c))) return next();
    const deps = req.app.locals.deps as AppDeps | undefined;
    if (deps) {
      // Clipped: the path is whatever the caller typed.
      const path = (req.originalUrl.split('?')[0] ?? '').slice(0, 120);
      await audit(deps.db, {
        action: 'access.refused',
        actorId: req.user.id,
        targetType: 'path',
        targetId: path.slice(0, 64),
        summary: `Refused ${req.method} ${path}: needs ${codes.join(' or ')}`,
        ...requestMeta(req),
      });
    }
    next(forbidden());
  };
}
