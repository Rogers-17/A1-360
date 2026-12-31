import type { NextConfig } from 'next';

// Where the Express API listens, seen from this server. Read at build time
// for the rewrite below, so set it before `npm run build` (see
// docs/deploy-hostinger.md). In one-app hosting (`npm run start:app`) Express
// answers /api/* itself and this rewrite is never reached.
const apiUrl = process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:4360';

const nextConfig: NextConfig = {
  // The whole app is behind sign-in and rendered per request, so Cache
  // Components and partial prefetching are left off.
  poweredByHeader: false,
  transpilePackages: ['@a1/core'],
  // `npm run dev:https` on a phone over the office network, or a tunnel host
  // given in DEV_ORIGIN (README). Only the dev server reads this.
  allowedDevOrigins: ['192.168.*.*', '10.*.*.*', '172.*.*.*', ...(process.env.DEV_ORIGIN ? [process.env.DEV_ORIGIN] : [])],
  // The browser only ever talks to this origin: /api/* is passed through to
  // the API, so the session cookie stays first-party.
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${apiUrl}/api/:path*` }];
  },
  // Hostinger's build sandbox blocks the loopback connection Turbopack's
  // child processes use for the Tailwind loader; worker threads need none.
  experimental: { turbopackPluginRuntimeStrategy: 'workerThreads' },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
