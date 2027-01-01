import { existsSync, readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';
import { defineConfig } from 'vitest/config';

// Only TEST_DATABASE_URL is taken from .env (a value already in the shell wins);
// nothing else from .env reaches the tests.
const fromFile = existsSync('.env') ? parseEnv(readFileSync('.env', 'utf8')).TEST_DATABASE_URL : undefined;
const testDatabaseUrl = process.env.TEST_DATABASE_URL ?? fromFile;

// Run through `npm run test`, which passes `--root .`. On Windows the root must
// use the same drive-letter case as the shell's working folder (VS Code often
// opens it as "c:\..."); otherwise modules load twice under two spellings of one
// path and every suite fails with "Cannot read properties of undefined (reading 'config')".
export default defineConfig({
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/api/test/**/*.test.ts', 'apps/web/test/**/*.test.ts'],
    environment: 'node',
    // The database tests share one _test database and empty its tables, so
    // test files run one after another (the whole suite still takes seconds).
    fileParallelism: false,
    env: testDatabaseUrl ? { TEST_DATABASE_URL: testDatabaseUrl } : {},
  },
});
