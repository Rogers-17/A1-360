import type { IncomingMessage, ServerResponse } from 'node:http';
import express, { type Express } from 'express';
import helmet from 'helmet';
import { toNodeHandler } from 'better-auth/node';
import { PUBLIC_AUTH_PATHS } from './auth';
import type { AppDeps } from './deps';
import { notFound } from './lib/http-error';
import { errorHandler, notFoundHandler } from './middleware/errors';
import { requireSameOrigin } from './middleware/origin';
import { attendanceRoutes, doorRoutes } from './routes/attendance';
import { auditRoutes } from './routes/audit';
import { authRoutes } from './routes/auth';
import { cronRoutes } from './routes/cron';
import { meRoutes } from './routes/me';
import { peopleRoutes } from './routes/people';
import { profileRoutes } from './routes/profile';
import { settingsRoutes } from './routes/settings';
import { usersRoutes } from './routes/users';

export type AppOptions = {
  /** One-app hosting (one-app.ts): renders every path outside /api/. */
  web?: (req: IncomingMessage, res: ServerResponse) => void;
};

/**
 * TRUST_PROXY arrives as text. Express reads text as a list of addresses, so
 * "true"/"false" and a hop count ("1") must become a boolean or a number.
 */
export function trustProxySetting(value: string): boolean | number | string {
  const v = value.trim().toLowerCase();
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (/^\d+$/.test(v)) return Number(v);
  return value;
}

export function createApp(deps: AppDeps, options: AppOptions = {}): Express {
  const app = express();
  // requirePermission reads these to write access.refused audit entries.
  app.locals.deps = deps;
  app.disable('x-powered-by');
  // Requests reach us through Hostinger's proxy, and the Next.js rewrite when the apps run apart.
  // TRUST_PROXY says which of them may report the client IP (audit log only).
  app.set('trust proxy', trustProxySetting(deps.env.TRUST_PROXY));

  // One app on one address: pages go to Next.js before helmet, whose headers
  // are for the API's JSON answers. Anything under /api/ stays with Express.
  const web = options.web;
  if (web) app.use((req, res, next) => (req.path === '/api' || req.path.startsWith('/api/') ? next() : web(req, res)));

  app.use(helmet());

  // Better Auth's own endpoints: only an allow-list is reachable from the
  // browser. Mounted before express.json(), which Better Auth must not see.
  const authHandler = toNodeHandler(deps.auth);
  app.all('/api/auth/{*path}', (req, res, next) => {
    const path = req.path.slice('/api/auth'.length);
    if (!PUBLIC_AUTH_PATHS.has(path)) return next(notFound());
    void authHandler(req, res);
  });

  app.use('/api/cron', cronRoutes(deps));

  app.use('/api/v1', express.json({ limit: '100kb' }), requireSameOrigin(deps.env.APP_URL));
  app.get('/api/v1/health', (_req, res) => {
    res.json({ ok: true });
  });
  app.use('/api/v1/auth', authRoutes(deps));
  app.use('/api/v1/me', meRoutes(deps));
  app.use('/api/v1/audit', auditRoutes(deps));
  app.use('/api/v1/settings', settingsRoutes(deps));
  app.use('/api/v1/users', usersRoutes(deps));
  app.use('/api/v1/door', doorRoutes(deps));
  // Before peopleRoutes, so /employees/:id/attendance is handled here with one session check.
  app.use('/api/v1', attendanceRoutes(deps));
  app.use('/api/v1', profileRoutes(deps));
  app.use('/api/v1', peopleRoutes(deps));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
