'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { PeopleOptions, UserDetail } from '@a1/core/services';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { TextField } from '@/components/ui/Field';
import { TempPasswordNotice } from '@/components/ui/TempPasswordNotice';
import { Toast } from '@/components/ui/Toast';
import { patchJson, postJson, type FieldErrors } from '@/lib/client-api';
import { formatDateTime } from '@/lib/format';
import { RolePicker } from './RolePicker';

type Action = 'deactivate' | 'reactivate' | 'temporary-password';

const ACTIONS: Record<Action, { title: string; body: string; label: string; danger?: boolean }> = {
  deactivate: {
    title: 'Deactivate this account?',
    body: 'They are signed out everywhere and can’t sign in. Their records and history stay. You can reactivate the account later.',
    label: 'Deactivate',
    danger: true,
  },
  reactivate: {
    title: 'Reactivate this account?',
    body: 'They get a new temporary password, shown to you once, and choose their own when they sign in.',
    label: 'Reactivate',
  },
  'temporary-password': {
    title: 'Give a temporary password?',
    body: 'Their current password stops working and they are signed out everywhere. You hand the new one over in person.',
    label: 'Make temporary password',
  },
};

/** One account: details, roles, and the guarded actions (deactivate, reactivate, temporary password). */
export function UserEditor({ user, roles, canViewEmployee }: { user: UserDetail; roles: PeopleOptions['roles']; canViewEmployee: boolean }) {
  const router = useRouter();
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [roleIds, setRoleIds] = useState<number[]>(user.roleIds);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [action, setAction] = useState<Action | null>(null);
  const [actionError, setActionError] = useState('');
  const [password, setPassword] = useState<string | null>(null);

  const dirty = name !== user.name || email !== user.email || [...roleIds].sort().join() !== [...user.roleIds].sort().join();
  const guarded = user.isSelf || user.isAdministrator;

  const save = async () => {
    setMessage('');
    setBusy(true);
    const result = await patchJson(`/api/v1/users/${user.id}`, { name, email, roleIds });
    setBusy(false);
    if (!result.ok) {
      setErrors(result.fields);
      if (Object.keys(result.fields).length === 0) setMessage(result.message);
      return;
    }
    setErrors({});
    setToast('The account was saved.');
    router.refresh();
  };

  const run = async (reason: string) => {
    if (!action) return;
    setActionError('');
    setBusy(true);
    const result = await postJson<{ temporaryPassword?: string }>(`/api/v1/users/${user.id}/${action}`, { reason });
    setBusy(false);
    if (!result.ok) {
      setActionError(result.fields.reason ?? result.message);
      return;
    }
    setAction(null);
    if (result.data.temporaryPassword) setPassword(result.data.temporaryPassword);
    else setToast('The account was deactivated.');
    router.refresh();
  };

  return (
    <>
      <section className="card" aria-labelledby="user-title">
        <div className="card-head">
          <div className="flex min-w-0 flex-col gap-1">
            <h2 id="user-title" className="t-h3">
              {user.name}
            </h2>
            <span className="flex flex-wrap gap-1.5">
              {user.isActive ? <span className="badge b-success">Active</span> : <span className="badge">Deactivated</span>}
              {user.isAdministrator && <span className="badge b-brand no-dot">Administrator</span>}
              {user.isSelf && <span className="badge no-dot">You</span>}
              {user.isActive && user.mustChangePassword && <span className="badge b-warning">Must choose a password</span>}
            </span>
          </div>
          <Link href="/settings/users" className="btn btn-ghost btn-sm">
            All users
          </Link>
        </div>
        <dl className="dl p-5">
          <dt>Last sign-in</dt>
          <dd>{user.lastSignInAt ? formatDateTime(user.lastSignInAt) : 'Never'}</dd>
          <dt>Account opened</dt>
          <dd>{formatDateTime(user.createdAt)}</dd>
          <dt>Staff register</dt>
          <dd>
            {user.employeeId && canViewEmployee ? (
              <Link href={`/hr/employees/${user.employeeId}`}>{user.staffId ?? 'Open the staff record'}</Link>
            ) : (
              (user.staffId ?? 'Not on the register')
            )}
          </dd>
        </dl>
      </section>

      {password && (
        <section className="card p-5" aria-label="Temporary password">
          <TempPasswordNotice name={user.name} password={password} />
        </section>
      )}

      <form
        className="card"
        aria-label="Account details"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {message && (
          <div className="alert alert-danger m-5 mb-0" role="alert">
            {message}
          </div>
        )}
        <div className="sec">
          <div>
            <h3 className="t-h3">Account</h3>
            {user.isAdministrator && !user.isSelf && (
              <p className="hint mt-1">Another administrator’s email and roles can’t be changed by you. They can change their own.</p>
            )}
          </div>
          <div className="fgrid">
            <TextField name="name" label="Full name" value={name} onChange={setName} error={errors.name} maxLength={191} />
            <TextField name="email" label="Work email" type="email" value={email} onChange={setEmail} error={errors.email} maxLength={191} />
          </div>
        </div>
        <div className="sec">
          <div>
            <h3 className="t-h3">Roles</h3>
            <p className="hint mt-1">Role changes take effect on their next page load.</p>
          </div>
          <RolePicker roles={roles} value={roleIds} onChange={setRoleIds} error={errors.roleIds} held={user.roleIds} />
        </div>
        <div className="dialog-foot">
          <button type="submit" className="btn btn-primary" disabled={busy || !dirty}>
            {busy && !action ? 'Saving…' : 'Save account'}
          </button>
        </div>
      </form>

      <section className="card" aria-labelledby="access-title">
        <div className="card-head">
          <h3 id="access-title" className="t-h3">
            Access
          </h3>
        </div>
        <div className="flex flex-col gap-3 p-5">
          {guarded ? (
            <p className="text-sm text-ink-3">
              {user.isSelf
                ? 'This is your own account. Change your password from My profile; another administrator deactivates it if needed.'
                : 'An administrator’s account can’t be reset or deactivated by another administrator. They can give up the role themselves first.'}
            </p>
          ) : user.isActive ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-outline" onClick={() => setAction('temporary-password')}>
                Make a temporary password
              </button>
              <button type="button" className="btn btn-danger-outline" onClick={() => setAction('deactivate')}>
                Deactivate account
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-outline" onClick={() => setAction('reactivate')}>
                Reactivate account
              </button>
            </div>
          )}
        </div>
      </section>

      <ConfirmDialog
        open={action !== null}
        title={action ? ACTIONS[action].title : ''}
        body={action ? ACTIONS[action].body : ''}
        confirmLabel={action ? ACTIONS[action].label : ''}
        danger={action ? ACTIONS[action].danger : false}
        askReason="required"
        busy={busy}
        error={actionError}
        onConfirm={(reason) => void run(reason)}
        onCancel={() => {
          setAction(null);
          setActionError('');
        }}
      />
      {toast && <Toast message={toast} onClose={() => setToast('')} />}
    </>
  );
}
