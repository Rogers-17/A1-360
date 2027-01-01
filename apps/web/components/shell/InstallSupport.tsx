'use client';

import { useEffect } from 'react';

/**
 * Registers the service worker (public/sw.js) that lets phones install A1 360
 * as an app. Production builds only, so development always loads fresh code.
 */
export function InstallSupport() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Installing is optional: the site works the same without it.
    });
  }, []);
  return null;
}
