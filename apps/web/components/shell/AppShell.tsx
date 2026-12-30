'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import type { ResolvedNavModule } from '@a1/core/auth';
import { Icon } from '@/components/ui/Icon';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';

type Props = {
  modules: ResolvedNavModule[];
  user: { name: string; roleLabel: string };
  children: ReactNode;
};

/**
 * Fixed sidebar + top bar; only the page area scrolls. Under 768 px the
 * sidebar becomes a drawer opened from the menu button.
 */
export function AppShell({ modules, user, children }: Props) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  return (
    <div className="app bg-bg">
      <div className="hidden h-full md:flex">
        <Sidebar modules={modules} roleLabel={user.roleLabel} />
      </div>

      {drawerOpen && (
        <div className="fixed inset-0 z-40 md:hidden" role="dialog" aria-modal="true" aria-label="Main menu">
          <button type="button" className="absolute inset-0 bg-[rgba(16,24,40,.45)]" aria-label="Close menu" onClick={() => setDrawerOpen(false)} />
          <div className="relative flex h-full w-[280px] max-w-[85vw]">
            <Sidebar modules={modules} roleLabel={user.roleLabel} inDrawer onNavigate={() => setDrawerOpen(false)} />
            <button
              type="button"
              className="btn btn-icon btn-ghost absolute top-3 -right-12 bg-white"
              aria-label="Close menu"
              onClick={() => setDrawerOpen(false)}
            >
              <Icon name="close" className="ico ico-lg" />
            </button>
          </div>
        </div>
      )}

      <div className="app-main">
        <TopBar modules={modules} pathname={pathname} user={user} onOpenMenu={() => setDrawerOpen(true)} />
        <main className="app-page" id="main">
          {children}
        </main>
      </div>
    </div>
  );
}
