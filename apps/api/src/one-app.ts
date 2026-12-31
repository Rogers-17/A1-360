import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import next from 'next';
import type { PrismaClient } from '@a1/core/db';
import { runSeed } from '@a1/core/seed';
import { boot } from './boot';

/**
 * One app on one address (`npm run start:app`, Hostinger's entry file), the
 * way SmartSchool runs its website and API from one folder: Express answers
 * /api/*, and every other path goes to the built Next.js web app, in a single
 * Node process. Each start also brings the database up to date, so a deploy
 * needs no terminal.
 */

// dist/one-app.js (or src/ under tsx) → the repo root and apps/web, built by `npm run build`.
const repoRoot = fileURLToPath(new URL('../../../', import.meta.url));
const webDir = path.join(repoRoot, 'apps/web');

void boot('app', async ({ db, env }) => {
  await setUpDatabase(db);
  // The web app's server code fetches the API (lib/server-api.ts). Hostinger
  // runs the app behind LiteSpeed, which takes over listen(), so there is no
  // local port to call: the pages reach the API at this app's own public
  // address (APP_URL), unless API_INTERNAL_URL says otherwise.
  process.env.API_INTERNAL_URL ||= env.APP_URL;
  const web = next({ dev: false, dir: webDir });
  await web.prepare();
  const handle = web.getRequestHandler();
  return {
    web: (req, res) => {
      handle(req, res).catch((error: unknown) => {
        console.error('[app] page failed', error);
        if (!res.headersSent) {
          res.statusCode = 500;
          res.end('Something went wrong.');
        }
      });
    },
  };
});

/**
 * `npm run db:deploy` then `npm run db:seed`, before any request is served:
 * new migrations are applied (they never delete data) and the seed adds only
 * what is missing (roles, settings, the first Admin from ADMIN_*). If either
 * fails the app stops rather than run on a half-updated database.
 */
async function setUpDatabase(db: PrismaClient): Promise<void> {
  const cli = path.join(repoRoot, 'node_modules/prisma/build/index.js');
  if (!existsSync(cli)) throw new Error('The Prisma CLI is missing from node_modules: run npm install, then build again.');
  console.log('[app] applying database migrations');
  await new Promise<void>((resolve, reject) => {
    const child = spawn(process.execPath, [cli, 'migrate', 'deploy'], { cwd: path.join(repoRoot, 'packages/core'), stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`prisma migrate deploy failed (exit ${code})`))));
  });
  await runSeed(db, process.env);
}
