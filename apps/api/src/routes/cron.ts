import { timingSafeEqual } from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { databaseIsUp } from '@a1/core/db';
import type { AppDeps } from '../deps';
import { unauthorized } from '../lib/http-error';

/** Constant-time compare of the x-a1-cron-secret header. The secret is never logged. */
export function secretMatches(given: string | undefined, expected: string): boolean {
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function requireCronSecret(expected: string): RequestHandler {
  return (req, _res, next) =>
    secretMatches(req.get('x-a1-cron-secret'), expected) ? next() : next(unauthorized('Missing or wrong cron secret.'));
}

/**
 * Jobs that hPanel cron calls (Hostinger has no always-on workers). Each one
 * is a GET with the x-a1-cron-secret header. P0 has only the health check.
 */
export function cronRoutes(deps: AppDeps): Router {
  const router = Router();
  router.use(requireCronSecret(deps.env.CRON_SECRET));

  router.get('/health', async (_req, res) => {
    const up = await databaseIsUp(deps.db);
    res.status(up ? 200 : 503).json({ ok: up, db: up ? 'up' : 'down', at: deps.now().toISOString() });
  });

  return router;
}
