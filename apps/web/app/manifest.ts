import type { MetadataRoute } from 'next';

/** Makes A1 360 installable as an app on phones and computers (served at /manifest.webmanifest). */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: 'A1 360',
    short_name: 'A1 360',
    description: 'Operations system for A-1 Technical Engineering Solutions Ltd',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    background_color: '#F7F7FB',
    theme_color: '#140F39',
    icons: [
      { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
