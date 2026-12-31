import { readFileSync } from 'node:fs';
import { defineConfig } from 'tsup';

// Server bundles for Hostinger: the API alone, or one app with the web app.
// @a1/core is TypeScript source, so it is bundled in. Every npm package (ours
// and core's) stays external and is loaded from node_modules, which `npm ci`
// at the repo root installs.
const deps = (path: string) => Object.keys(JSON.parse(readFileSync(path, 'utf8')).dependencies ?? {});
const external = [...deps('package.json'), ...deps('../../packages/core/package.json')].filter((d) => !d.startsWith('@a1/'));

export default defineConfig({
  entry: ['src/server.ts', 'src/one-app.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  clean: true,
  sourcemap: true,
  noExternal: [/^@a1\//],
  external: [...external, ...external.map((d) => new RegExp(`^${d.replace('/', '\\/')}\\/`))],
});
