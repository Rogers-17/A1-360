import { timingSafeEqual } from 'node:crypto';
import { Router, type RequestHandler } from 'express';
import { databaseIsUp } from '@a1/core/db';
import { absenceMessage, absenceTemplate, planAbsenceEmails, recordAbsenceEmails, recordEmailOutcome } from '@a1/core/services';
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
 * is a GET with the x-a1-cron-secret header.
 */
export function cronRoutes(deps: AppDeps): Router {
  const router = Router();
  router.use(requireCronSecret(deps.env.CRON_SECRET));

  router.get('/health', async (_req, res) => {
    const up = await databaseIsUp(deps.db);
    res.status(up ? 200 : 503).json({ ok: up, db: up ? 'up' : 'down', at: deps.now().toISOString() });
  });

  /**
   * P3: the daily "not checked in" email. Safe to call every few minutes: it
   * sends nothing until the time set in Settings → Policy, and only once a day.
   */
  router.get('/attendance-absent', async (_req, res) => {
    const plan = await planAbsenceEmails(deps.db, deps.now());
    if (!plan.send) return res.json({ sent: 0, reason: plan.reason });
    const template = await absenceTemplate(deps.db);
    let sent = 0;
    let failed = 0;
    for (const list of plan.lists) {
      try {
        await deps.sendMail(absenceMessage(template, list, plan.day, deps.env.APP_URL));
        sent++;
      } catch (error) {
        failed++;
        console.error('[cron] absence email failed', (error as Error).message);
      }
    }
    await recordAbsenceEmails(deps.db, plan.day, sent, failed, plan.absent);
    await recordEmailOutcome(deps.db, 'absence', true, deps.now(), sent);
    await recordEmailOutcome(deps.db, 'absence', false, deps.now(), failed);
    res.json({ sent, failed, absent: plan.absent });
  });

  return router;
}
