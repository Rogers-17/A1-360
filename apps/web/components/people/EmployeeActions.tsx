'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { EmployeeDetail, PeopleOptions } from '@a1/core/services';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Icon } from '@/components/ui/Icon';
import { TempPasswordNotice } from '@/components/ui/TempPasswordNotice';
import { Toast } from '@/components/ui/Toast';
import { postJson } from '@/lib/client-api';
import { EditRecordDrawer } from './EditRecordDrawer';
import { ResetPasswordButton } from './ResetPasswordButton';

type Props = {
  employee: EmployeeDetail;
  /** Department and supervisor choices: present only for people who may edit the record. */
  options: PeopleOptions | null;
  canResetPassword: boolean;
  /** manage_attendance_codes: Print ID card and Reissue QR code. */
  canCards: boolean;
  /** The tabs, shown to the left of the icons. */
  children: ReactNode;
};

type Action = 'end' | 'reinstate' | 'reissue';

const DIALOG: Record<Action, { title: (name: string) => string; body: string; confirm: string; danger: boolean }> = {
  end: {
    title: (name) => `End ${name}’s employment?`,
    body: 'They leave the register, their account is closed and they are signed out everywhere. Their records and history stay.',
    confirm: 'End employment',
    danger: true,
  },
  reinstate: {
    title: (name) => `Put ${name} back on the register?`,
    body: 'They return to the register. Their account stays closed until someone reactivates it in Settings → Users.',
    confirm: 'Put back',
    danger: false,
  },
  reissue: {
    title: (name) => `Reissue ${name}’s QR code?`,
    body: 'Their current ID card stops working at once, for scanning in and out. Print and hand over the new card.',
    confirm: 'Reissue QR code',
    danger: false,
  },
};

/** The profile's top-right icons, as SmartSchool has them: ✎ edit, 🔑 reset password, ⋮ more. */
export function EmployeeActions({ employee: e, options, canResetPassword, canCards, children }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [action, setAction] = useState<Action | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [password, setPassword] = useState<string | null>(null);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  const editButton = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const closeEdit = useCallback(() => {
    setEditing(false);
    editButton.current?.focus();
  }, []);

  const run = async (reason: string) => {
    if (!action) return;
    setError('');
    setBusy(true);
    const path = action === 'reissue' ? `/api/v1/employees/${e.id}/staff-card/reissue` : `/api/v1/employees/${e.id}/${action}`;
    const result = await postJson(path, { reason });
    setBusy(false);
    if (!result.ok) return setError(result.fields.reason ?? result.message);
    setToast(
      action === 'reissue'
        ? 'A new QR code was issued. The old card no longer works: print the new one.'
        : action === 'end'
          ? `${e.name} has left the register.`
          : `${e.name} is back on the register.`,
    );
    setAction(null);
    router.refresh();
  };

  const canEdit = e.canManage && options !== null;
  const showMenu = canCards || e.canManage;
  const pick = (next: Action) => {
    setMenuOpen(false);
    setError('');
    setAction(next);
  };

  return (
    <>
      <div className="profile-bar">
        {children}
        {(canEdit || canResetPassword || showMenu) && (
          <div className="actions">
            {canEdit && (
              <button ref={editButton} type="button" className="btn btn-ghost btn-icon" aria-label="Edit record" title="Edit record" onClick={() => setEditing(true)}>
                <Icon name="edit" />
              </button>
            )}
            {canResetPassword && <ResetPasswordButton userId={e.userId} name={e.name} onIssued={setPassword} />}
            {showMenu && (
              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  aria-label="More actions"
                  title="More actions"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((o) => !o)}
                >
                  <Icon name="more" />
                </button>
                {menuOpen && (
                  <div className="menu absolute top-11 right-0 z-30" role="menu">
                    {canCards && e.isActive && (
                      <>
                        <Link className="menu-item" role="menuitem" href={`/hr/employees/${e.id}/card`}>
                          Print ID card
                        </Link>
                        <button type="button" className="menu-item" role="menuitem" onClick={() => pick('reissue')}>
                          Reissue QR code…
                        </button>
                      </>
                    )}
                    {e.canManage && (
                      <>
                        {canCards && e.isActive && <div className="menu-sep" />}
                        {e.isActive ? (
                          <button type="button" className="menu-item text-danger" role="menuitem" onClick={() => pick('end')}>
                            End employment…
                          </button>
                        ) : (
                          <button type="button" className="menu-item" role="menuitem" onClick={() => pick('reinstate')}>
                            Put back on the register…
                          </button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
      {password && <TempPasswordNotice name={e.name} password={password} />}
      {editing && options && <EditRecordDrawer employee={e} options={options} onClose={closeEdit} onSaved={(message) => (setToast(message), closeEdit())} />}
      <ConfirmDialog
        open={action !== null}
        title={action ? DIALOG[action].title(e.name) : ''}
        body={action ? DIALOG[action].body : ''}
        confirmLabel={action ? DIALOG[action].confirm : ''}
        danger={action ? DIALOG[action].danger : false}
        askReason="required"
        busy={busy}
        error={error}
        onConfirm={(reason) => void run(reason)}
        onCancel={() => {
          setAction(null);
          setError('');
        }}
      />
      {toast && <Toast message={toast} onClose={closeToast} />}
    </>
  );
}
