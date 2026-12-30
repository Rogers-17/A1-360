import { createPrisma } from '@a1/core/db';
import { env, EnvError } from '@a1/core/env';
import { createApp } from './app';
import { createAuth } from './auth';
import { createMailer } from './lib/mail';

function start() {
  const config = env();
  const db = createPrisma(config.DATABASE_URL);
  const app = createApp({
    env: config,
    db,
    auth: createAuth(db, config),
    sendMail: createMailer(config),
    now: () => new Date(),
  });

  // Hostinger's Node.js apps pass the port in PORT; locally we use API_PORT.
  const port = Number(process.env.PORT ?? config.API_PORT);
  const server = app.listen(port, () => {
    console.log('[api] A1 360 API listening on http://localhost:%d (%s)', port, config.NODE_ENV);
  });

  const stop = (signal: string) => {
    console.log('[api] %s received, closing', signal);
    server.close(() => {
      void db.$disconnect().finally(() => process.exit(0));
    });
  };
  process.on('SIGINT', () => stop('SIGINT'));
  process.on('SIGTERM', () => stop('SIGTERM'));
}

try {
  start();
} catch (error) {
  if (error instanceof EnvError) {
    console.error(`[api] ${error.message}\nCopy .env.example to .env at the repo root and fill it in.`);
    process.exit(1);
  }
  throw error;
}
