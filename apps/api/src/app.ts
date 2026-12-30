import express, { type Express } from 'express';
import helmet from 'helmet';
import { toNodeHandler } from 'better-auth/node';
import { PUBLIC_AUTH_PATHS } from './auth';
import type { AppDeps } from './deps';
import { notFound } from './lib/http-error';
import { errorHandler, notFoundHandler } from './middleware/errors';
import { requireSameOrigin } from './middleware/origin';
import { auditRoutes } from './routes/audit';
import { authRoutes } from './routes/auth';
import { cronRoutes } from './routes/cron';
import { meRoutes } from './routes/me';
import { settingsRoutes } from './routes/settings';

export function createApp(deps: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  // Requests reach us through the Next.js rewrite and Hostinger's proxy.
  // TRUST_PROXY says which of them may report the client IP (audit log only).
  app.set('trust proxy', deps.env.TRUST_PROXY);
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

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
