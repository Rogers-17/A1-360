'use client';

import { useCallback, useSyncExternalStore } from 'react';

const KEY = 'a1360.sidebar';
const CHANGE = 'a1360-sidebar-change';
const SMALL_TABLET = '(max-width: 1023px)';

function subscribe(onChange: () => void) {
  const media = window.matchMedia(SMALL_TABLET);
  window.addEventListener('storage', onChange);
  window.addEventListener(CHANGE, onChange);
  media.addEventListener('change', onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(CHANGE, onChange);
    media.removeEventListener('change', onChange);
  };
}

function read(): boolean {
  let saved: string | null = null;
  try {
    saved = window.localStorage.getItem(KEY);
  } catch {
    // Storage blocked (private mode): fall back to the screen width.
  }
  if (saved === 'compact') return true;
  if (saved === 'full') return false;
  return window.matchMedia(SMALL_TABLET).matches;
}

/**
 * The desktop sidebar's icon-rail state, remembered in this browser. Until the
 * person chooses, it is compact on small tablets (768–1023 px) and full above.
 * The server renders it full; the saved choice applies after hydration.
 */
export function useCompactSidebar(): [boolean, (compact: boolean) => void] {
  const compact = useSyncExternalStore(subscribe, read, () => false);
  const setCompact = useCallback((next: boolean) => {
    try {
      window.localStorage.setItem(KEY, next ? 'compact' : 'full');
    } catch {
      // Not remembered, but still applied below for this page.
    }
    window.dispatchEvent(new Event(CHANGE));
  }, []);
  return [compact, setCompact];
}
