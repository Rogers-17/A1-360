'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { postJson, type FieldErrors } from '@/lib/client-api';
import { Icon } from '@/components/ui/Icon';

type State =
  | { kind: 'idle' }
  | { kind: 'wrong' }
  | { kind: 'locked'; message: string }
  | { kind: 'error'; message: string };

export function SignInForm({ expired }: { expired: boolean }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showForgot, setShowForgot] = useState(false);
  const [busy, setBusy] = useState(false);
  const [fields, setFields] = useState<FieldErrors>({});
  const [state, setState] = useState<State>({ kind: 'idle' });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const local: FieldErrors = {};
    if (!email.trim()) local.email = 'Enter your work email.';
    if (!password) local.password = 'Enter your password.';
    setFields(local);
    if (Object.keys(local).length > 0) return;

    setBusy(true);
    const result = await postJson<{ mustChangePassword: boolean }>('/api/v1/auth/sign-in', { email: email.trim(), password });
    if (result.ok) {
      router.replace(result.data.mustChangePassword ? '/change-password' : '/');
      router.refresh();
      return;
    }
    setBusy(false);
    setPassword('');
    if (result.code === 'invalid_input') setFields(result.fields);
    else if (result.code === 'invalid_credentials') setState({ kind: 'wrong' });
    else if (result.code === 'locked') setState({ kind: 'locked', message: result.message });
    else setState({ kind: 'error', message: result.message });
  };

  return (
    <section
      className="my-auto flex w-full max-w-[420px] flex-col gap-4 rounded-lg border border-line bg-white p-6 shadow-md md:p-8"
      aria-labelledby="si-title"
    >
      <div>
        <h2 id="si-title" className="t-h1">
          Sign in
        </h2>
        <p className="mt-1 text-[13px] text-ink-3">Use your A-1 work email.</p>
      </div>

      {expired && state.kind === 'idle' && (
        <div className="alert alert-info" role="status">
          Your session ended. Please sign in again.
        </div>
      )}
      {state.kind === 'wrong' && (
        <div className="alert alert-danger" role="alert">
          <Icon name="alert" className="ico ico-sm mt-px" />
          <span>
            <strong>Email or password is wrong.</strong> After 5 wrong tries the account locks for 15 minutes.
          </span>
        </div>
      )}
      {state.kind === 'locked' && (
        <div className="alert alert-warning" role="alert">
          <Icon name="lock" className="ico ico-sm mt-px" />
          <span>
            <strong>Account locked.</strong> {state.message}
          </span>
        </div>
      )}
      {state.kind === 'error' && (
        <div className="alert alert-danger" role="alert">
          {state.message}
        </div>
      )}

      <form className="flex flex-col gap-4" onSubmit={submit} noValidate>
        <label className="field">
          Work email
          <input
            className="input"
            type="email"
            name="email"
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={fields.email ? true : undefined}
            aria-describedby={fields.email ? 'email-err' : undefined}
          />
          {fields.email && (
            <span id="email-err" className="err">
              {fields.email}
            </span>
          )}
        </label>

        <label className="field">
          Password
          <span className="relative">
            <input
              className="input pr-16"
              type={showPassword ? 'text' : 'password'}
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              aria-invalid={fields.password ? true : undefined}
              aria-describedby={fields.password ? 'pw-err' : undefined}
            />
            <button
              type="button"
              className="btn btn-ghost btn-sm absolute top-0.5 right-1 md:top-0.5"
              aria-pressed={showPassword}
              onClick={() => setShowPassword((s) => !s)}
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
          </span>
          {fields.password && (
            <span id="pw-err" className="err">
              {fields.password}
            </span>
          )}
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[13px] text-ink-2">Sessions last up to 8 hours.</span>
          <button type="button" className="text-[13px] text-link hover:underline" onClick={() => setShowForgot((s) => !s)}>
            Forgot password?
          </button>
        </div>
        {showForgot && (
          <div className="alert alert-info" role="status">
            Ask HR or an Admin for a temporary password. You will choose your own when you sign in.
          </div>
        )}

        <button type="submit" className="btn btn-primary btn-lg w-full" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </section>
  );
}
