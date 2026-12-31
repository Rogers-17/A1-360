import { createServer, type RequestListener } from 'node:http';
import { createPrisma, type PrismaClient } from '@a1/core/db';
import { env, EnvError, type Env } from '@a1/core/env';
import { createApp, type AppOptions } from './app';
import { createAuth } from './auth';
import { createMailer } from './lib/mail';

/**
 * Starts the server: the API on its own (server.ts) or the API with the web
 * app in one process (one-app.ts). The server listens first; `prepare` then
 * runs before the app takes requests: the one app sets up the database there
 * and tells the web app where to reach the API.
 */
export type BootContext = { port: number; db: PrismaClient; env: Env };

export async function boot(label: string, prepare: (ctx: BootContext) => AppOptions | Promise<AppOptions> = () => ({})): Promise<void> {
  try {
    const config = env();
    const db = createPrisma(config.DATABASE_URL);
    // Hostinger's Node.js apps pass the port in PORT; locally we use API_PORT.
    const port = Number(process.env.PORT ?? config.API_PORT);
    // Listen straight away (Hostinger expects it within seconds). Hostinger
    // starts the app on the first request after a quiet spell, so requests that
    // arrive during setup wait for it (a few seconds) instead of getting an error.
    const ready: { app?: RequestListener } = {};
    const waiting: Array<(app: RequestListener) => void> = [];
    const server = createServer((req, res) => {
      if (ready.app) ready.app(req, res);
      else waiting.push((app) => app(req, res));
    });
    server.listen(port, () => {
      console.log(`[${label}] A1 360 listening on http://localhost:${port} (${config.NODE_ENV})`);
    });
    const options = await prepare({ port, db, env: config });
    const app = createApp({ env: config, db, auth: createAuth(db, config), sendMail: createMailer(config), now: () => new Date() }, options);
    ready.app = app;
    console.log(`[${label}] ready`);
    for (const serve of waiting.splice(0)) serve(app);

    const stop = (signal: string) => {
      console.log(`[${label}] ${signal} received, closing`);
      server.close(() => {
        void db.$disconnect().finally(() => process.exit(0));
      });
    };
    process.on('SIGINT', () => stop('SIGINT'));
    process.on('SIGTERM', () => stop('SIGTERM'));
  } catch (error) {
    if (error instanceof EnvError) {
      console.error(`[${label}] ${error.message}\nCopy .env.example to .env at the repo root and fill it in.`);
      process.exit(1);
    }
    console.error(`[${label}] could not start:`, error);
    process.exit(1);
  }
}
