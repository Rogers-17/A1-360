/**
 * `npm run db:seed`: the idempotent seed in src/seed/run.ts, against
 * DATABASE_URL. The one app runs the same seed itself at every start.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadEnv } from 'dotenv';
import { createPrisma } from '../src/db/index';
import { runSeed } from '../src/seed/run';

// The one .env for the monorepo is at the repo root.
loadEnv({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../.env'), quiet: true });

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set (copy .env.example to .env at the repo root)');
  const db = createPrisma(url);
  try {
    await runSeed(db, process.env);
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('[seed] failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
