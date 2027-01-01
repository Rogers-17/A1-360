'use client';

import Link from 'next/link';
import type { RefObject } from 'react';
import type { ResolvedNavModule } from '@a1/core/auth';
import { Icon, type IconName } from '@/components/ui/Icon';
import { currentPhoneTab, phoneTabs, type PhoneTabKey } from '@/lib/phone-tabs';

type Props = {
  modules: ResolvedNavModule[];
  pathname: string;
  menuOpen: boolean;
  menuButtonRef: RefObject<HTMLButtonElement | null>;
  onOpenMenu: () => void;
};

const ICON: Record<PhoneTabKey, IconName> = { home: 'home', attendance: 'calendar', checkin: 'qr', me: 'me' };

/**
 * The phone app's bottom bar (phones only), after the canvas staff-app
 * `.tabbar`: Home · Attendance · raised QR check-in · Me · Menu. Menu opens the
 * full sidebar as the secondary options.
 */
export function PhoneTabBar({ modules, pathname, menuOpen, menuButtonRef, onOpenMenu }: Props) {
  const current = currentPhoneTab(pathname);
  return (
    <nav className="tabbar" aria-label="App">
      {phoneTabs(modules).map((tab) =>
        tab.key === 'checkin' ? (
          <Link key={tab.key} href={tab.href} className="tabbar-qr" aria-current={current === tab.key ? 'page' : undefined}>
            <span className="tabbar-qr-btn" aria-hidden="true">
              <Icon name="qr" className="ico ico-lg" />
            </span>
            {tab.label}
          </Link>
        ) : (
          <Link key={tab.key} href={tab.href} aria-current={current === tab.key ? 'page' : undefined}>
            <Icon name={ICON[tab.key]} className="ico ico-lg" />
            {tab.label}
          </Link>
        ),
      )}
      <button ref={menuButtonRef} type="button" aria-expanded={menuOpen} aria-haspopup="dialog" onClick={onOpenMenu}>
        <Icon name="menu" className="ico ico-lg" />
        Menu
      </button>
    </nav>
  );
}
