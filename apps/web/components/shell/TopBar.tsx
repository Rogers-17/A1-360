'use client';

import Link from 'next/link';
import { isNavCurrent, type ResolvedNavModule } from '@a1/core/auth';
import type { ShellUser } from './AppShell';
import { UserMenu } from './UserMenu';

type Props = {
  modules: ResolvedNavModule[];
  pathname: string;
  user: ShellUser;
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

/**
 * Top bar from the canvas: breadcrumb and account menu. On phones the A-1 logo
 * leads (the menu lives in the bottom tab bar).
 */
export function TopBar({ modules, pathname, user }: Props) {
  const crumbs = crumbsFor(modules, pathname);
  return (
    <header className="tb">
      <Link href="/" className="tb-logo mobile-only" aria-label="A1 360 home">
        {/* eslint-disable-next-line @next/next/no-img-element -- the small static logo; no image optimisation needed */}
        <img src="/a1-logo-white.png" alt="" width={26} height={26} />
      </Link>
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
