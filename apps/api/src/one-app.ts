import { fileURLToPath } from 'node:url';
import next from 'next';
import { boot } from './boot';

/**
 * One app on one address (`npm run start:app`), the way SmartSchool runs its
 * website and API from one folder: Express answers /api/*, and every other
 * path goes to the built Next.js web app, in a single Node process.
 */

// dist/one-app.js (or src/ under tsx) → apps/web, built by `npm run build`.
const webDir = fileURLToPath(new URL('../../web', import.meta.url));

void boot('app', async (port) => {
  // The web app's server code fetches the API over loopback (lib/server-api.ts): here that is this same process.
  process.env.API_INTERNAL_URL = `http://127.0.0.1:${port}`;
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
