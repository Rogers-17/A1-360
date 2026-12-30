'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { postJson } from '@/lib/client-api';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import type { ShellUser } from './AppShell';

export function UserMenu({ user }: { user: ShellUser }) {
  const { name, roleLabel } = user;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    const onClick = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const signOut = async () => {
    setBusy(true);
    await postJson('/api/v1/auth/sign-out', {});
    router.replace('/sign-in');
    router.refresh();
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        className="btn btn-ghost gap-2 px-1.5"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Account: ${name}, ${roleLabel}`}
        onClick={() => setOpen((o) => !o)}
      >
        <Avatar userId={user.id} name={name} photoUpdatedAt={user.photoUpdatedAt} />
        <span className="desktop-only flex flex-col items-start leading-tight">
          <span className="text-[13px] font-semibold text-ink">{name}</span>
          <span className="text-xs font-normal text-ink-3">{roleLabel}</span>
        </span>
      </button>
      {open && (
        <div className="menu absolute top-11 right-0 z-30 w-60" role="menu">
          <Link className="menu-item" role="menuitem" href="/profile" onClick={() => setOpen(false)}>
            <Icon name="hr" className="ico ico-sm" />
            My profile
          </Link>
          <Link className="menu-item" role="menuitem" href="/change-password" onClick={() => setOpen(false)}>
            <Icon name="key" className="ico ico-sm" />
            Change password
          </Link>
          <button type="button" className="menu-item" role="menuitem" onClick={signOut} disabled={busy}>
            <Icon name="signout" className="ico ico-sm" />
            {busy ? 'Signing out…' : 'Sign out'}
          </button>
        </div>
      )}
    </div>
  );
}
