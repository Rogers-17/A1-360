'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { AUTH_RULES, checkNewPassword, PASSWORD_PROBLEM_TEXT } from '@a1/core/auth';
import { postJson, type FieldErrors } from '@/lib/client-api';

export function ChangePasswordForm({ email }: { email: string }) {
  const router = useRouter();
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const [confirm, setConfirm] = useState('');
  const [fields, setFields] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setMessage('');
    const local: FieldErrors = {};
    if (!currentPassword) local.currentPassword = 'Enter your current password.';
    const problem = checkNewPassword({ email, newPassword, currentPassword });
    if (problem) local.newPassword = PASSWORD_PROBLEM_TEXT[problem];
    if (!local.newPassword && confirm !== newPassword) local.confirm = 'The two new passwords do not match.';
    setFields(local);
    if (Object.keys(local).length > 0) return;

    setBusy(true);
    const result = await postJson('/api/v1/me/password', { currentPassword, newPassword });
    if (result.ok) {
      router.replace('/');
      router.refresh();
      return;
    }
    setBusy(false);
    setFields(result.fields);
    if (Object.keys(result.fields).length === 0) setMessage(result.message);
  };

  const input = (
    name: 'currentPassword' | 'newPassword' | 'confirm',
    label: string,
    value: string,
    set: (v: string) => void,
    autoComplete: string,
    hint?: string,
  ) => (
    <label className="field">
      {label}
      <input
        className="input"
        type="password"
        name={name}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => set(e.target.value)}
        aria-invalid={fields[name] ? true : undefined}
        aria-describedby={fields[name] ? `${name}-err` : hint ? `${name}-hint` : undefined}
      />
      {fields[name] ? (
        <span id={`${name}-err`} className="err">
          {fields[name]}
        </span>
      ) : (
        hint && (
          <span id={`${name}-hint`} className="hint">
            {hint}
          </span>
        )
      )}
    </label>
  );

  return (
    <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
      {message && (
        <div className="alert alert-danger" role="alert">
          {message}
        </div>
      )}
      {input('currentPassword', 'Current password', currentPassword, setCurrent, 'current-password')}
      {input(
        'newPassword',
        'New password',
        newPassword,
        setNew,
        'new-password',
        `At least ${AUTH_RULES.minPasswordLength} characters, and not your email address.`,
      )}
      {input('confirm', 'New password again', confirm, setConfirm, 'new-password')}
      <p className="hint">Saving signs you out on every other device.</p>
      <button type="submit" className="btn btn-primary btn-lg w-full" disabled={busy}>
        {busy ? 'Saving…' : 'Save password'}
      </button>
    </form>
  );
}
