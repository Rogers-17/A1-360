'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { EmployeeDetail, PeopleOptions } from '@a1/core/services';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Toast } from '@/components/ui/Toast';
import { patchJson, postJson, type FieldErrors } from '@/lib/client-api';
import { formatDate, formatDateTime, initials } from '@/lib/format';
import { EmployeeFieldset, employeePayload, type EmployeeValues } from './EmployeeFieldset';

type Props = { employee: EmployeeDetail; options: PeopleOptions | null; canOpenAccount: boolean };

const valuesOf = (e: EmployeeDetail): EmployeeValues => ({
  staffId: e.staffId,
  jobTitle: e.jobTitle,
  departmentId: e.department ? String(e.department.id) : '',
  supervisorId: e.supervisor ? String(e.supervisor.id) : '',
  phone: e.phone ?? '',
  startDate: e.startDate ?? '',
});

/** One staff record. Everyone who may see it gets the details; HR also gets the edit form and leaver actions. */
export function EmployeeRecord({ employee: e, options, canOpenAccount }: Props) {
  const router = useRouter();
  const initial = valuesOf(e);
  const [values, setValues] = useState<EmployeeValues>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [action, setAction] = useState<'end' | 'reinstate' | null>(null);
  const [actionError, setActionError] = useState('');
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);

  const save = async () => {
    setMessage('');
    setBusy(true);
    const result = await patchJson(`/api/v1/employees/${e.id}`, employeePayload(values));
    setBusy(false);
    if (!result.ok) {
      setErrors(result.fields);
      if (Object.keys(result.fields).length === 0) setMessage(result.message);
      return;
    }
    setErrors({});
    setToast('The staff record was saved.');
    router.refresh();
  };

  const run = async (reason: string) => {
    if (!action) return;
    setActionError('');
    setBusy(true);
    const result = await postJson(`/api/v1/employees/${e.id}/${action}`, { reason });
    setBusy(false);
    if (!result.ok) {
      setActionError(result.fields.reason ?? result.message);
      return;
    }
    setAction(null);
    router.refresh();
  };

  return (
    <>
      <section className="card" aria-labelledby="emp-name">
        <div className="card-head">
          <div className="person">
            <span className="avatar size-12 text-base" aria-hidden="true">
              {initials(e.name)}
            </span>
            <span className="flex min-w-0 flex-col gap-1">
              <h2 id="emp-name" className="t-h3">
                {e.name}
              </h2>
              <span className="flex flex-wrap gap-1.5">
                <span className="badge mono">{e.staffId}</span>
                {e.isActive ? <span className="badge b-success">On the register</span> : <span className="badge">Left</span>}
                {e.isActive && !e.accountActive && <span className="badge b-warning">Account closed</span>}
              </span>
            </span>
          </div>
          <Link href="/hr/employees" className="btn btn-ghost btn-sm">
            All employees
          </Link>
        </div>
        <dl className="dl p-5">
          <dt>Job title</dt>
          <dd>{e.jobTitle || '—'}</dd>
          <dt>Department</dt>
          <dd>{e.department?.name ?? '—'}</dd>
          <dt>Reports to</dt>
          <dd>{e.supervisor ? <Link href={`/hr/employees/${e.supervisor.id}`}>{e.supervisor.name}</Link> : '—'}</dd>
          <dt>Work email</dt>
          <dd>
            <a href={`mailto:${e.email}`}>{e.email}</a>
          </dd>
          <dt>Work phone</dt>
          <dd>{e.phone ? <a href={`tel:${e.phone.replace(/\s+/g, '')}`}>{e.phone}</a> : '—'}</dd>
          <dt>Started</dt>
          <dd>{formatDate(e.startDate)}</dd>
          {e.reports.length > 0 && (
            <>
              <dt>Their team</dt>
              <dd className="flex flex-wrap gap-x-3 gap-y-1">
                {e.reports.map((r) => (
                  <Link key={r.id} href={`/hr/employees/${r.id}`}>
                    {r.name}
                  </Link>
                ))}
              </dd>
            </>
          )}
          {e.emergencyContact && (
            <>
              <dt>Emergency contact</dt>
              <dd>
                {e.emergencyContact.name
                  ? `${e.emergencyContact.name}${e.emergencyContact.relationship ? ` (${e.emergencyContact.relationship})` : ''}${e.emergencyContact.phone ? `, ${e.emergencyContact.phone}` : ''}`
                  : 'Not given'}
              </dd>
            </>
          )}
          {!e.isActive && (
            <>
              <dt>Left</dt>
              <dd>
                {e.endedAt ? formatDateTime(e.endedAt) : '—'}
                {e.endReason && <span className="hint block">{e.endReason}</span>}
              </dd>
            </>
          )}
          {canOpenAccount && (
            <>
              <dt>Account</dt>
              <dd>
                <Link href={`/settings/users/${e.userId}`}>Open in Settings → Users</Link>
              </dd>
            </>
          )}
        </dl>
      </section>

      {e.canManage && options && (
        <form
          className="card"
          aria-label="Edit staff record"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="card-head">
            <h3 className="t-h3">Staff record</h3>
          </div>
          {message && (
            <div className="alert alert-danger m-5 mb-0" role="alert">
              {message}
            </div>
          )}
          <div className="p-5">
            <EmployeeFieldset values={values} onChange={setValues} errors={errors} options={options} selfId={e.id} current={{ department: e.department, supervisor: e.supervisor }} />
          </div>
          <div className="dialog-foot">
            {e.isActive ? (
              <button type="button" className="btn btn-danger-outline mr-auto" onClick={() => setAction('end')}>
                End employment
              </button>
            ) : (
              <button type="button" className="btn btn-outline mr-auto" onClick={() => setAction('reinstate')}>
                Put back on the register
              </button>
            )}
            <button type="submit" className="btn btn-primary" disabled={busy || !dirty}>
              {busy && !action ? 'Saving…' : 'Save record'}
            </button>
          </div>
        </form>
      )}

      <ConfirmDialog
        open={action !== null}
        title={action === 'end' ? `End ${e.name}’s employment?` : `Put ${e.name} back on the register?`}
        body={
          action === 'end'
            ? 'They leave the register, their account is closed and they are signed out everywhere. Their records and history stay.'
            : 'They return to the register. Their account stays closed until someone reactivates it in Settings → Users.'
        }
        confirmLabel={action === 'end' ? 'End employment' : 'Put back'}
        danger={action === 'end'}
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
