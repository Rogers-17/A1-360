/**
 * Builds the zip that is uploaded to Hostinger by hand (no GitHub deploy).
 *
 *   npm run package   ->   deploy/a1-360-YYYY-MM-DD-HHMM.zip
 *
 * Only an allow-list of paths goes in, so secrets (.env*), local agent files
 * (AGENTS.md, CLAUDE.md, prompts/), builds and node_modules can never be
 * shipped by mistake. Hostinger installs and builds from the zip.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, rmSync, statSync, writeFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Top-level paths that belong in the upload. Everything else stays behind.
const INCLUDE = ['package.json', 'package-lock.json', '.npmrc', 'tsconfig.base.json', 'scripts/build.mjs', 'apps', 'packages'];

// Never packed, at any depth.
const SKIP_DIRS = new Set(['node_modules', '.next', 'dist', 'out', 'generated', 'coverage', 'test', '.turbo', 'uploads', '.uploads']);
const SKIP_FILE = [/^\.env/, /^AGENTS\.md$/, /^CLAUDE\.md$/, /\.log$/, /\.tsbuildinfo$/, /^next-env\.d\.ts$/, /^\.DS_Store$/];

// A last check on the final list: if any of these appear, stop.
const FORBIDDEN = [/(^|\/)\.env(?!\.example$)/, /(^|\/)AGENTS\.md$/, /(^|\/)CLAUDE\.md$/, /(^|\/)prompts\//, /(^|\/)node_modules\//];

function walk(rel, out) {
  const abs = path.join(root, rel);
  const stat = statSync(abs);
  if (stat.isDirectory()) {
    for (const name of readdirSync(abs)) {
      const child = path.posix.join(rel, name);
      if (statSync(path.join(root, child)).isDirectory()) {
        if (!SKIP_DIRS.has(name)) walk(child, out);
      } else if (!SKIP_FILE.some((re) => re.test(name))) {
        out.push(child);
      }
    }
  } else {
    out.push(rel);
  }
}

const files = [];
for (const entry of INCLUDE) {
  if (!existsSync(path.join(root, entry))) throw new Error(`Missing ${entry}: run this from a complete checkout.`);
  walk(entry, files);
}
const bad = files.filter((f) => FORBIDDEN.some((re) => re.test(f)));
if (bad.length) throw new Error(`Refusing to package: ${bad.join(', ')}`);

const stamp = new Date().toISOString().slice(0, 16).replace('T', '-').replace(':', '');
const outDir = path.join(root, 'deploy');
mkdirSync(outDir, { recursive: true });
const zipPath = path.join(outDir, `a1-360-${stamp}.zip`);
const listPath = path.join(outDir, '.file-list.txt');
writeFileSync(listPath, files.join('\n') + '\n');

try {
  if (process.platform === 'win32') {
    // Windows' own tar (bsdtar) writes zip files; Git Bash's GNU tar does not.
    const tar = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
    execFileSync(tar, ['-a', '-c', '-f', zipPath, '-T', listPath], { cwd: root, stdio: 'inherit' });
  } else {
    execFileSync('zip', ['-q', zipPath, '-@'], { cwd: root, input: files.join('\n'), stdio: ['pipe', 'inherit', 'inherit'] });
  }
} finally {
  rmSync(listPath, { force: true });
}

const mb = (statSync(zipPath).size / 1024 / 1024).toFixed(1);
console.log(`[package] ${files.length} files -> ${path.relative(root, zipPath)} (${mb} MB)`);
console.log('[package] Not included: .env*, AGENTS.md, CLAUDE.md, prompts/, node_modules, builds, tests.');
