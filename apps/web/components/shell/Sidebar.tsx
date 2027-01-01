'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { isNavCurrent, type ResolvedNavModule } from '@a1/core/auth';
import { Icon, MODULE_ICON } from '@/components/ui/Icon';
import { useCompactSidebar } from './useCompactSidebar';

type Props = {
  modules: ResolvedNavModule[];
  roleLabel: string;
  /** In the mobile drawer the sidebar is always full width. */
  inDrawer?: boolean;
  onNavigate?: () => void;
  /** In the drawer: the close (X) button in the sidebar header. */
  onClose?: () => void;
};

/**
 * Sidebar from the canvas (Sidebar.dc.html): the groups the user holds a
 * permission in, each with its built links. One group is open at a time (the
 * current page's group on arrival); groups slide open and shut. Collapses to
 * an icon rail on desktop (remembered per browser).
 */
export function Sidebar({ modules, roleLabel, inDrawer = false, onNavigate, onClose }: Props) {
  const pathname = usePathname();
  const [compact, setCompact] = useCompactSidebar();
  const activeKey = modules.find((m) => m.links.some((l) => isNavCurrent(pathname, l)))?.key ?? null;
  const [open, setOpen] = useState<string | null>(activeKey);
  // Moving to a page in another group opens that group (and closes the rest).
  const [seenActive, setSeenActive] = useState(activeKey);
  if (seenActive !== activeKey) {
    setSeenActive(activeKey);
    setOpen(activeKey);
  }
  const expanded = inDrawer || !compact;

  const toggle = (key: string) => setOpen((current) => (current === key ? null : key));

  return (
    <nav className={`sb${expanded ? '' : ' is-compact'}${inDrawer ? ' in-drawer' : ''}`} aria-label="Main menu">
      <div className="flex min-h-10 items-center gap-2.5 px-3.5 pt-4 pb-3">
        <Link href="/" className="flex min-w-0 items-center gap-2.5" aria-label="A1 360 home" onClick={onNavigate}>
          {/* The canvas logo: the white A1 emblem on the indigo sidebar. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/a1-logo-white.png" alt="" width={36} height={36} className="size-9 flex-none object-contain" />
          {expanded && (
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="text-[17px] leading-none font-bold">A1 360</span>
              <span className="text-[11px] leading-tight text-[#A9A6C4]">A-1 Technical Engineering</span>
            </span>
          )}
        </Link>
        {onClose && (
          <button type="button" className="sb-close" aria-label="Close menu" onClick={onClose}>
            <Icon name="close" className="ico ico-lg" />
          </button>
        )}
      </div>

      <div className="sb-scroll">
        {modules.map((mod) => {
          const icon = MODULE_ICON[mod.key] ?? 'overview';
          const active = mod.key === activeKey;
          if (!expanded) {
            return (
              <Link
                key={mod.key}
                href={mod.href}
                className={`cbtn${active ? ' is-active' : ''}`}
                title={mod.label}
                data-tip={mod.label}
                aria-label={mod.label}
              >
                <Icon name={icon} className="ico ico-lg" />
              </Link>
            );
          }
          const isOpen = open === mod.key;
          return (
            <div key={mod.key} className={`sb-mod${isOpen ? ' is-open' : ''}`}>
              <button
                type="button"
                className={`g-btn${active ? ' is-active' : ''}`}
                aria-expanded={isOpen}
                onClick={() => toggle(mod.key)}
              >
                <Icon name={icon} />
                <span>{mod.label}</span>
                <svg className={`chev${isOpen ? ' open' : ''}`} width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 6l6 6-6 6" />
                </svg>
              </button>
              <div className={`sb-group${isOpen ? ' is-open' : ''}`} inert={!isOpen}>
                <div className="sb-subs">
                  {mod.links.map((link) => (
                    <Link
                      key={link.href}
                      href={link.href}
                      className="sub"
                      aria-current={isNavCurrent(pathname, link) ? 'page' : undefined}
                      onClick={onNavigate}
                    >
                      {link.label}
                    </Link>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex flex-col gap-1.5 border-t border-white/12 p-2.5">
        {expanded && (
          <span className="flex items-center gap-2 px-2.5 text-xs text-[#A9A6C4]">
            <span aria-hidden="true" className="size-2 rounded-full bg-[#2FB36B]" />
            Online · viewing as {roleLabel}
          </span>
        )}
        {!inDrawer && (
          <button
            type="button"
            className="g-btn"
            style={{ justifyContent: expanded ? 'flex-start' : 'center' }}
            onClick={() => setCompact(!compact)}
            aria-label={expanded ? 'Collapse menu' : 'Expand menu'}
          >
            <Icon name={expanded ? 'collapse' : 'expand'} />
            {expanded && <span>Collapse menu</span>}
          </button>
        )}
      </div>
    </nav>
  );
}
