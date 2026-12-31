'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { EmployeeDetail, PeopleOptions } from '@a1/core/services';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Toast } from '@/components/ui/Toast';
import { patchJson, postJson, type FieldErrors } from '@/lib/client-api';
import { formatDate, formatDateTime } from '@/lib/format';
import { CONTRACT_LABELS, GENDER_LABELS, MARITAL_LABELS } from '@/lib/people-labels';
import { ContractForm } from './ContractForm';
import { EmployeeFieldset, employeePayload, type EmployeeValues } from './EmployeeFieldset';
import { ResetPasswordButton } from './ResetPasswordButton';

type Props = {
  employee: EmployeeDetail;
  options: PeopleOptions | null;
  canOpenAccount: boolean;
  /** Holds manage_users, the account is active and it isn't the viewer's own. */
  canResetPassword: boolean;
};

const valuesOf = (e: EmployeeDetail): EmployeeValues => ({
  staffId: e.staffId,
  jobTitle: e.jobTitle,
  departmentId: e.department ? String(e.department.id) : '',
  supervisorId: e.supervisor ? String(e.supervisor.id) : '',
  phone: e.phone ?? '',
  startDate: e.startDate ?? '',
});

/** One staff record. Everyone who may see it gets the details; HR also gets the edit form and leaver actions. */
export function EmployeeRecord({ employee: e, options, canOpenAccount, canResetPassword }: Props) {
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
      <section className="card" aria-labelledby="job-title">
        <div className="card-head">
          <h2 id="job-title" className="t-h3">
            Job and contract
          </h2>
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
          <dt>Contract</dt>
          <dd>
            {CONTRACT_LABELS[e.contract.contractType] ?? e.contract.contractType}
            {e.contract.contractEndsOn && ` · ends ${formatDate(e.contract.contractEndsOn)}`}
          </dd>
          {e.contract.probationEndsOn && (
            <>
              <dt>Probation ends</dt>
              <dd>{formatDate(e.contract.probationEndsOn)}</dd>
            </>
          )}
          <dt>Works at</dt>
          <dd>{e.contract.workLocation || '—'}</dd>
          <dt>Qualifications</dt>
          <dd className="whitespace-pre-line">{e.contract.qualification || '—'}</dd>
          <dt>Experience</dt>
          <dd className="whitespace-pre-line">{e.contract.workExperience || '—'}</dd>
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
                {canResetPassword && <ResetPasswordButton userId={e.userId} name={e.name} />}
              </dd>
            </>
          )}
        </dl>
      </section>

      {e.personal && (
        <section className="card" aria-labelledby="personal-title">
          <div className="card-head">
            <h2 id="personal-title" className="t-h3">
              Personal details
            </h2>
            <span className="text-[13px] text-ink-3">Kept by {e.name} in My profile. Seen by HR only.</span>
          </div>
          <dl className="dl p-5">
            <dt>Date of birth</dt>
            <dd>{formatDate(e.personal.dateOfBirth)}</dd>
            <dt>Gender</dt>
            <dd>{e.personal.gender ? GENDER_LABELS[e.personal.gender] : '—'}</dd>
            <dt>Marital status</dt>
            <dd>{e.personal.maritalStatus ? MARITAL_LABELS[e.personal.maritalStatus] : '—'}</dd>
            <dt>Father’s name</dt>
            <dd>{e.personal.fatherName ?? '—'}</dd>
            <dt>Mother’s name</dt>
            <dd>{e.personal.motherName ?? '—'}</dd>
            <dt>Personal phone</dt>
            <dd>{e.personal.personalPhone ?? '—'}</dd>
            <dt>Current address</dt>
            <dd>{e.personal.address || '—'}</dd>
            <dt>Permanent address</dt>
            <dd>{e.personal.permanentAddress || '—'}</dd>
          </dl>
        </section>
      )}

      {e.canManage && <ContractForm key={JSON.stringify([e.contract, e.hrNotes])} employeeId={e.id} contract={e.contract} hrNotes={e.hrNotes ?? ''} />}

      {e.canManage && options && (
        <form
          className="card"
          id="edit-record"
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
