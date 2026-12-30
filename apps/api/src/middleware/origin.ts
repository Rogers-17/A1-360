import type { RequestHandler } from 'express';
import { HttpError } from '../lib/http-error';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * CSRF guard for cookie-authenticated writes: a POST/PUT/PATCH/DELETE must
 * come from the web app's own origin. Server-to-server calls without an
 * Origin header are allowed only when the browser did not mark them
 * cross-site.
 */
export function requireSameOrigin(allowedOrigin: string): RequestHandler {
  const allowed = new URL(allowedOrigin).origin;
  return (req, _res, next) => {
    if (SAFE_METHODS.has(req.method)) return next();
    const origin = req.get('origin');
    if (origin) {
      return origin === allowed ? next() : next(new HttpError(403, 'bad_origin', 'Request blocked.'));
    }
    const site = req.get('sec-fetch-site');
    if (site && site !== 'same-origin' && site !== 'none') {
      return next(new HttpError(403, 'bad_origin', 'Request blocked.'));
    }
    next();
  };
}
