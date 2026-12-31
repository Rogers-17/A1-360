'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ResolvedNavModule } from '@a1/core/auth';
import { Icon } from '@/components/ui/Icon';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

type Props = {
  modules: ResolvedNavModule[];
  user: ShellUser;
  children: ReactNode;
};

export type ShellUser = { id: string; name: string; roleLabel: string; photoUpdatedAt: string | null };

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * Fixed sidebar + top bar; only the page area scrolls. Under 768 px the
 * sidebar becomes a drawer opened from the menu button: focus moves into it,
 * Tab stays inside, and Escape or closing returns focus to the menu button.
 */
export function AppShell({ modules, user, children }: Props) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = usePathname();
  const drawerRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!drawerOpen) return;
    const drawer = drawerRef.current;
    const returnTo = menuButtonRef.current;
    drawer?.querySelector<HTMLElement>('.sb a[href]')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDrawerOpen(false);
        return;
      }
      if (event.key !== 'Tab' || !drawer) return;
      const items = [...drawer.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      returnTo?.focus();
    };
  }, [drawerOpen]);

  return (
    <div className="app bg-bg">
      <div className="hidden h-full md:flex">
        <Sidebar modules={modules} roleLabel={user.roleLabel} />
      </div>

      {drawerOpen && (
        <div ref={drawerRef} className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Main menu">
          <button type="button" tabIndex={-1} className="absolute inset-0 bg-[rgba(16,24,40,.45)]" aria-label="Close menu" onClick={() => setDrawerOpen(false)} />
          <div className="relative flex h-full w-75 max-w-[calc(100vw-60px)]">
            <Sidebar modules={modules} roleLabel={user.roleLabel} inDrawer onNavigate={() => setDrawerOpen(false)} />
            <button
              type="button"
              className="btn btn-icon btn-ghost absolute top-3 -right-13 size-11 rounded-full bg-white text-ink shadow-(--shadow-md)"
              aria-label="Close menu"
              onClick={() => setDrawerOpen(false)}
            >
              <Icon name="close" className="ico ico-lg" />
            </button>
          </div>
        </div>
      )}

      <div className="app-main">
        <TopBar modules={modules} pathname={pathname} user={user} menuButtonRef={menuButtonRef} onOpenMenu={() => setDrawerOpen(true)} />
        <main className="app-page" id="main">
          {children}
        </main>
      </div>
    </div>
  );
}
