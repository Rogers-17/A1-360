import type { Request, RequestHandler } from 'express';
import { HttpError } from '../lib/http-error';

/**
 * Fixed-window counters kept in memory. Right for one Node process (Hostinger
 * Cloud runs one per app). With several processes, move the counts to the
 * database so they are shared.
 */
export function createLimiter(options: { limit: number; windowMs: number; now: () => Date }) {
  const hits = new Map<string, { count: number; resetAt: number }>();
  return {
    /** Counts one attempt; says whether it is allowed and when the window ends. */
    hit(key: string): { allowed: boolean; retryAfterSeconds: number } {
      const t = options.now().getTime();
      if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt <= t) hits.delete(k);
      let entry = hits.get(key);
      if (!entry || entry.resetAt <= t) {
        entry = { count: 0, resetAt: t + options.windowMs };
        hits.set(key, entry);
      }
      entry.count++;
      return { allowed: entry.count <= options.limit, retryAfterSeconds: Math.max(1, Math.ceil((entry.resetAt - t) / 1000)) };
    },
  };
}

export type Limiter = ReturnType<typeof createLimiter>;

/**
 * Refuses with 429 once any of the keys for this request is over its limit.
 * Every attempt counts, allowed or not.
 */
export function rateLimit(rules: ReadonlyArray<{ limiter: Limiter; key: (req: Request) => string | null }>, message: string): RequestHandler {
  return (req, res, next) => {
    let wait = 0;
    for (const rule of rules) {
      const key = rule.key(req);
      if (!key) continue;
      const result = rule.limiter.hit(key);
      if (!result.allowed) wait = Math.max(wait, result.retryAfterSeconds);
    }
    if (wait > 0) {
      res.set('Retry-After', String(wait));
      return next(new HttpError(429, 'too_many_attempts', message));
    }
    next();
  };
}
