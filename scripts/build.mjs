/**
 * `npm run build`: the Prisma client, then the API bundles (the API alone and
 * the one app), then the web app. A plain Node script rather than a chain of
 * `npm run` calls, because Hostinger's build-command list only offered
 * package.json scripts that don't call `npm run` themselves.
 */
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

for (const step of ['npm run db:generate', 'npm run build -w @a1/api', 'npm run build -w @a1/web']) {
  console.log(`[build] ${step}`);
  // Throws on a failed step, so the build stops with a non-zero exit code.
  execSync(step, { cwd: root, stdio: 'inherit' });
}
