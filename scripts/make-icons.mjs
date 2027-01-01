// Makes the installable app's icons from the white A-1 logo on the brand indigo.
// Run once after the logo changes: `node scripts/make-icons.mjs`. The PNGs are
// committed; the build does not run this.
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = fileURLToPath(new URL('..', import.meta.url));
const logo = path.join(root, 'apps/web/public/a1-logo-white.png');
const out = path.join(root, 'apps/web/public/icons');
const INDIGO = { r: 20, g: 15, b: 57, alpha: 1 };

/** The logo centred on an indigo square; `share` is the logo's width as a part of the icon. */
async function icon(file, size, share) {
  const inner = Math.round(size * share);
  const mark = await sharp(logo).resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).toBuffer();
  await sharp({ create: { width: size, height: size, channels: 4, background: INDIGO } })
    .composite([{ input: mark, gravity: 'centre' }])
    .png()
    .toFile(path.join(out, file));
  console.log(`[icons] ${file} ${size}×${size}`);
}

mkdirSync(out, { recursive: true });
await icon('icon-192.png', 192, 0.7);
await icon('icon-512.png', 512, 0.7);
// Android crops "maskable" icons to a circle or squircle: keep the logo inside the safe middle.
await icon('icon-maskable-512.png', 512, 0.56);
// iPhone home screen (iOS rounds the corners itself).
await icon('apple-touch-icon.png', 180, 0.66);
// Browser tab.
await icon('favicon-64.png', 64, 0.78);
