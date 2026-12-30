'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * The Settings sections (canvas vertical tabs). Only the sections the user
 * holds a permission for are listed: absent, not disabled. Below 1024 px they
 * become a row that scrolls sideways.
 */
export function SettingsNav({
  links,
  label = 'Settings sections',
  row = false,
}: {
  links: { href: string; label: string }[];
  label?: string;
  /** Always a row (HR's section tabs), not a side list on wide screens. */
  row?: boolean;
}) {
  const pathname = usePathname();
  return (
    <nav className={row ? 'snav snav-row' : 'snav'} aria-label={label}>
      {links.map((link) => (
        <Link
          key={link.href}
          href={link.href}
          aria-current={pathname === link.href || pathname.startsWith(`${link.href}/`) ? 'page' : undefined}
        >
          {link.label}
        </Link>
      ))}
    </nav>
  );
}
