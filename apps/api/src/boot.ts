import { createPrisma } from '@a1/core/db';
import { env, EnvError } from '@a1/core/env';
import { createApp, type AppOptions } from './app';
import { createAuth } from './auth';
import { createMailer } from './lib/mail';

/**
 * Starts the server: the API on its own (server.ts) or the API with the web
 * app in one process (one-app.ts). `options` gets the port before the app is
 * built, so the web app can be told where to reach the API.
 */
export async function boot(label: string, options: (port: number) => AppOptions | Promise<AppOptions> = () => ({})): Promise<void> {
  try {
    const config = env();
    const db = createPrisma(config.DATABASE_URL);
    // Hostinger's Node.js apps pass the port in PORT; locally we use API_PORT.
    const port = Number(process.env.PORT ?? config.API_PORT);
    const app = createApp({ env: config, db, auth: createAuth(db, config), sendMail: createMailer(config), now: () => new Date() }, await options(port));
    const server = app.listen(port, () => {
      console.log('[%s] A1 360 listening on http://localhost:%d (%s)', label, port, config.NODE_ENV);
    });

    const stop = (signal: string) => {
      console.log('[%s] %s received, closing', label, signal);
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
    throw error;
  }
}
