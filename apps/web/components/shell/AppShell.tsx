'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { ResolvedNavModule } from '@a1/core/auth';
import { PhoneTabBar } from './PhoneTabBar';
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
 * Fixed sidebar + top bar; only the page area scrolls. Under 768 px the app
 * looks like a phone app: a bottom tab bar, and the sidebar becomes a drawer
 * that slides in from the tab bar's Menu button. Focus moves into the drawer,
 * Tab stays inside, and Escape or closing returns focus to the Menu button.
 * The closed drawer stays in the page (for the slide) but is inert.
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

      <div
        ref={drawerRef}
        className={`nav-drawer md:hidden${drawerOpen ? ' is-open' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label="Main menu"
        inert={!drawerOpen}
      >
        <button type="button" tabIndex={-1} className="nav-drawer-scrim" aria-label="Close menu" onClick={() => setDrawerOpen(false)} />
        <div className="nav-drawer-panel">
          <Sidebar modules={modules} roleLabel={user.roleLabel} inDrawer onNavigate={() => setDrawerOpen(false)} onClose={() => setDrawerOpen(false)} />
        </div>
      </div>

      <div className="app-main">
        <TopBar modules={modules} pathname={pathname} user={user} />
        <main className="app-page" id="main">
          {children}
        </main>
        <PhoneTabBar modules={modules} pathname={pathname} menuOpen={drawerOpen} menuButtonRef={menuButtonRef} onOpenMenu={() => setDrawerOpen(true)} />
      </div>
    </div>
  );
}
