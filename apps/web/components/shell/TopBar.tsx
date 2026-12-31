'use client';

import type { RefObject } from 'react';
import { isNavCurrent, type ResolvedNavModule } from '@a1/core/auth';
import { Icon } from '@/components/ui/Icon';
import type { ShellUser } from './AppShell';
import { UserMenu } from './UserMenu';

type Props = {
  modules: ResolvedNavModule[];
  pathname: string;
  user: ShellUser;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  onOpenMenu: () => void;
};

/** Where the canvas breadcrumb differs from the sidebar label. */
const CRUMB_LABEL: Record<string, string> = { '/settings/company': 'Company and profile' };

function crumbsFor(modules: ResolvedNavModule[], pathname: string): string[] {
  for (const mod of modules) {
    const link = mod.links.find((l) => isNavCurrent(pathname, l));
    if (link) return [mod.label, CRUMB_LABEL[link.href] ?? link.label];
  }
  if (pathname === '/change-password') return ['Change password'];
  if (pathname === '/profile') return ['My profile'];
  return ['A1 360'];
}

/** Top bar from the canvas: menu button (mobile), breadcrumb, account menu. */
export function TopBar({ modules, pathname, user, menuButtonRef, onOpenMenu }: Props) {
  const crumbs = crumbsFor(modules, pathname);
  return (
    <header className="tb">
      <button ref={menuButtonRef} type="button" className="btn btn-ghost btn-icon mobile-only" aria-label="Open menu" onClick={onOpenMenu}>
        <Icon name="menu" className="ico ico-lg" />
      </button>
      <nav aria-label="Breadcrumb" className="crumbs">
        {crumbs.map((label, i) =>
          i === crumbs.length - 1 ? (
            <span key={label} className="here" aria-current="page">
              {label}
            </span>
          ) : (
            <span key={label} className="desktop-only">
              {label}
              <span aria-hidden="true" className="ml-1.5">
                /
              </span>
            </span>
          ),
        )}
      </nav>
      <div className="ml-auto flex flex-none items-center gap-1">
        <UserMenu user={user} />
      </div>
    </header>
  );
}
