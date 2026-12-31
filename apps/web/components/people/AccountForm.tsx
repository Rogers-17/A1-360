'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { PeopleOptions } from '@a1/core/services';
import { TextField } from '@/components/ui/Field';
import { TempPasswordNotice } from '@/components/ui/TempPasswordNotice';
import { postJson, type FieldErrors } from '@/lib/client-api';
import { EmployeeFieldset, emptyEmployee, employeePayload, type EmployeeValues } from './EmployeeFieldset';
import { RolePicker } from './RolePicker';

type Created = { user: { id: string; name: string; email: string; employeeId: number | null; staffId: string | null }; temporaryPassword: string };

type Props = {
  options: PeopleOptions;
  /** 'user': Settings → Users (staff record optional). 'employee': HR onboarding (staff record required). */
  mode: 'user' | 'employee';
  /** Where the "back" links go. */
  backHref: string;
};

/**
 * Opens an account: name, email, roles and (optionally) the staff record, in
 * one step. The temporary password is shown once, on this screen.
 */
export function AccountForm({ options, mode, backHref }: Props) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [roleIds, setRoleIds] = useState<number[]>([]);
  const [withEmployee, setWithEmployee] = useState(mode === 'employee');
  const [employee, setEmployee] = useState<EmployeeValues>(emptyEmployee);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<Created | null>(null);

  const submit = async () => {
    setMessage('');
    const local: FieldErrors = {};
    if (!name.trim()) local.name = 'Enter the person’s full name.';
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) local.email = 'Enter a valid email address.';
    if (roleIds.length === 0) local.roleIds = 'Give the person at least one role.';
    setErrors(local);
    if (Object.keys(local).length > 0) return;

    setBusy(true);
    const result = await postJson<Created>(mode === 'employee' ? '/api/v1/employees' : '/api/v1/users', {
      name,
      email,
      roleIds,
      employee: withEmployee ? employeePayload(employee, true) : null,
    });
    setBusy(false);
    if (!result.ok) {
      setErrors(result.fields);
      if (Object.keys(result.fields).length === 0) setMessage(result.message);
      return;
    }
    setCreated(result.data);
    router.refresh();
  };

  if (created) {
    const recordHref =
      mode === 'employee' && created.user.employeeId ? `/hr/employees/${created.user.employeeId}` : `/settings/users/${created.user.id}`;
    return (
      <section className="card max-w-[720px]" aria-labelledby="created-title">
        <div className="card-head">
          <h2 id="created-title" className="t-h3">
            Account opened
          </h2>
        </div>
        <div className="flex flex-col gap-4 p-5">
          {created.user.staffId && (
            <p className="text-sm">
              Staff ID: <strong className="mono">{created.user.staffId}</strong>
            </p>
          )}
          <TempPasswordNotice name={created.user.name} password={created.temporaryPassword} />
          <p className="text-sm text-ink-3">
            {created.user.email} also gets an email saying the account is ready. The email never contains the password.
          </p>
        </div>
        <div className="dialog-foot">
          <Link href={backHref} className="btn btn-outline">
            Back to the list
          </Link>
          <Link href={recordHref} className="btn btn-primary">
            Open the record
          </Link>
        </div>
      </section>
    );
  }

  return (
    <form
      className="card max-w-[720px]"
      aria-label={mode === 'employee' ? 'Onboard an employee' : 'New user'}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="card-head">
        <h2 className="t-h3">{mode === 'employee' ? 'Onboard an employee' : 'New user'}</h2>
        <Link href={backHref} className="btn btn-ghost btn-sm">
          Cancel
        </Link>
      </div>
      {message && (
        <div className="alert alert-danger m-5 mb-0" role="alert">
          {message}
        </div>
      )}
      <div className="sec">
        <div>
          <h3 className="t-h3">Account</h3>
          <p className="hint mt-1">They sign in with this email. A temporary password is made for them; you hand it over.</p>
        </div>
        <div className="fgrid">
          <TextField name="name" label="Full name (required)" value={name} onChange={setName} error={errors.name} maxLength={191} autoComplete="off" placeholder="[Technician 3]" />
          <TextField name="email" label="Work email (required)" type="email" inputMode="email" value={email} onChange={setEmail} error={errors.email} maxLength={191} autoComplete="off" placeholder="name@a1lib.com" />
        </div>
      </div>
      <div className="sec">
        <div>
          <h3 className="t-h3">Roles</h3>
          <p className="hint mt-1">What they can see and do. You can only give roles whose permissions you hold yourself.</p>
        </div>
        <RolePicker roles={options.roles} value={roleIds} onChange={setRoleIds} error={errors.roleIds} />
      </div>
      <div className="sec">
        <div>
          <h3 className="t-h3">Staff register</h3>
          <p className="hint mt-1">Employees are on the register; outside accounts (an auditor, say) need not be.</p>
        </div>
        <div className="flex flex-col gap-4">
          {mode === 'user' && (
            <label className="check-row">
              <input type="checkbox" className="check" checked={withEmployee} onChange={(e) => setWithEmployee(e.target.checked)} />
              <span>This person is an employee: add them to the staff register</span>
            </label>
          )}
          {withEmployee && <EmployeeFieldset values={employee} onChange={setEmployee} errors={errors} prefix="employee." options={options} isNew />}
        </div>
      </div>
      <div className="dialog-foot">
        <Link href={backHref} className="btn btn-outline">
          Cancel
        </Link>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Opening…' : 'Open account'}
        </button>
      </div>
    </form>
  );
}
