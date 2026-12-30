'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * The Settings sections (canvas vertical tabs). Only the sections the user
 * holds a permission for are listed: absent, not disabled. Below 1024 px they
 * become a row that scrolls sideways.
 */
export function SettingsNav({ links }: { links: { href: string; label: string }[] }) {
  const pathname = usePathname();
  return (
    <nav className="snav" aria-label="Settings sections">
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
