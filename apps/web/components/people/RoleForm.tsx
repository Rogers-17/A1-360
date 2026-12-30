'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { coversScope, scopesFor, type PermissionCode, type PermissionMap, type Scope } from '@a1/core/auth';
import type { PermissionGroup, RoleDetail } from '@a1/core/services';
import { Field, TextField } from '@/components/ui/Field';
import { Toast } from '@/components/ui/Toast';
import { patchJson, postJson, type FieldErrors } from '@/lib/client-api';

const SCOPES: { value: Scope; label: string }[] = [
  { value: 'all', label: 'Everyone' },
  { value: 'team', label: 'Own team' },
  { value: 'projects', label: 'Own projects' },
];

type Props = { role?: RoleDetail; groups: PermissionGroup[]; held: PermissionMap };

/**
 * Create or edit a role: name, description and its permissions, each with a
 * scope. You can only add a permission you hold yourself at that scope; ones
 * the role already has stay editable.
 */
export function RoleForm({ role, groups, held }: Props) {
  const router = useRouter();
  const original = new Map<PermissionCode, Scope>((role?.grants ?? []).map((g) => [g.code, g.scope]));
  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [grants, setGrants] = useState<Map<PermissionCode, Scope>>(() => new Map(original));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');

  const canGrant = (code: PermissionCode, scope: Scope) => original.get(code) === scope || coversScope(scopesFor(held, code), scope);
  const firstGrantable = (code: PermissionCode) => SCOPES.find((s) => canGrant(code, s.value))?.value ?? null;
  const lockedAdmin = (code: PermissionCode) => Boolean(role?.isProtected) && code === 'manage_roles';

  const toggle = (code: PermissionCode, on: boolean) =>
    setGrants((current) => {
      const next = new Map(current);
      if (!on) next.delete(code);
      else {
        const scope = original.get(code) ?? firstGrantable(code);
        if (scope) next.set(code, scope);
      }
      return next;
    });
  const setScope = (code: PermissionCode, scope: Scope) => setGrants((current) => new Map(current).set(code, scope));

  const submit = async () => {
    setMessage('');
    if (!name.trim()) {
      setErrors({ name: 'Give the role a name.' });
      return;
    }
    setBusy(true);
    const body = { name, description, grants: [...grants].map(([code, scope]) => ({ code, scope })) };
    const result = role ? await patchJson(`/api/v1/roles/${role.id}`, body) : await postJson<{ role: RoleDetail }>('/api/v1/roles', body);
    setBusy(false);
    if (!result.ok) {
      setErrors(result.fields);
      const fieldText = Object.entries(result.fields).find(([k]) => k.startsWith('grants'))?.[1];
      setMessage(fieldText ?? (Object.keys(result.fields).length === 0 ? result.message : ''));
      return;
    }
    setErrors({});
    if (role) {
      setToast('The role was saved. It applies on each holder’s next page load.');
      router.refresh();
    } else {
      router.push('/settings/roles');
      router.refresh();
    }
  };

  return (
    <form
      className="card"
      aria-label={role ? `Edit role ${role.name}` : 'New role'}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="card-head">
        <div className="flex flex-col gap-1">
          <h2 className="t-h3">{role ? role.name : 'New role'}</h2>
          {role && (
            <span className="text-[13px] text-ink-3">
              {role.people} {role.people === 1 ? 'person has' : 'people have'} this role
            </span>
          )}
        </div>
        <Link href="/settings/roles" className="btn btn-ghost btn-sm">
          All roles
        </Link>
      </div>
      <div className="note m-5 mb-0">
        Changes to roles and permissions need the CEO’s written approval (named and dated), logged in the Decision Register
        before you save.
      </div>
      {message && (
        <div className="alert alert-danger m-5 mb-0" role="alert">
          {message}
        </div>
      )}
      <div className="fgrid p-5">
        <TextField name="name" label="Role name (required)" value={name} onChange={setName} error={errors.name} maxLength={64} placeholder="Store keeper" />
        <Field name="description" label="What this role is for" error={errors.description}>
          {(a11y) => <input className="input" value={description} maxLength={255} onChange={(e) => setDescription(e.target.value)} {...a11y} />}
        </Field>
      </div>
      {groups.map((group) => (
        <fieldset key={group.module} className="border-t border-line">
          <legend className="t-h3 px-5 pt-4 pb-2">{group.label}</legend>
          {group.permissions.map((p) => {
            const scope = grants.get(p.code);
            const checked = scope !== undefined;
            const addable = firstGrantable(p.code) !== null;
            const disabled = lockedAdmin(p.code) || (!checked && !addable);
            return (
              <div key={p.code} className="perm">
                <label className="check-row" style={disabled && !checked ? { cursor: 'not-allowed', opacity: 0.6 } : undefined}>
                  <input type="checkbox" className="check" checked={checked} disabled={disabled} onChange={(e) => toggle(p.code, e.target.checked)} />
                  <span>
                    {p.description}
                    <span className="hint block">
                      <span className="mono text-[12px] text-ink-3">{p.code}</span>
                      {lockedAdmin(p.code) && ' · The Admin role always keeps this.'}
                      {!checked && !addable && ' · You don’t hold this yourself, so you can’t grant it.'}
                    </span>
                  </span>
                </label>
                {checked && (
                  <select
                    className="select"
                    aria-label={`Who “${p.description}” covers`}
                    value={scope}
                    disabled={lockedAdmin(p.code)}
                    onChange={(e) => setScope(p.code, e.target.value as Scope)}
                  >
                    {SCOPES.filter((s) => canGrant(p.code, s.value)).map((s) => (
                      <option key={s.value} value={s.value}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            );
          })}
        </fieldset>
      ))}
      <div className="dialog-foot">
        <Link href="/settings/roles" className="btn btn-outline">
          Cancel
        </Link>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save role'}
        </button>
      </div>
      {toast && <Toast message={toast} onClose={() => setToast('')} />}
    </form>
  );
}
