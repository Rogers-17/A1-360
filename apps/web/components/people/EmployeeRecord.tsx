import Link from 'next/link';
import type { EmployeeDetail, EmployeePayView } from '@a1/core/services';
import { formatDate, formatDateTime } from '@/lib/format';
import { CONTRACT_LABELS, GENDER_LABELS, MARITAL_LABELS } from '@/lib/people-labels';

type Props = {
  employee: EmployeeDetail;
  /** Bank and tax: only for people who may open the Pay tab. */
  pay: EmployeePayView | null;
  canOpenAccount: boolean;
};

/** The Profile tab of a staff record: label and value rows, as SmartSchool lays them out. Editing is in the ✎ drawer. */
export function EmployeeRecord({ employee: e, pay, canOpenAccount }: Props) {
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
          {e.hrNotes && (
            <>
              <dt>HR notes</dt>
              <dd className="whitespace-pre-line">{e.hrNotes}</dd>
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

      <section className="card" aria-labelledby="contact-title">
        <div className="card-head">
          <h2 id="contact-title" className="t-h3">
            Contact
          </h2>
        </div>
        <dl className="dl p-5">
          <dt>Work email</dt>
          <dd>
            <a href={`mailto:${e.email}`}>{e.email}</a>
          </dd>
          <dt>Work phone</dt>
          <dd>{e.phone ? <a href={`tel:${e.phone.replace(/\s+/g, '')}`}>{e.phone}</a> : '—'}</dd>
          {e.personal && (
            <>
              <dt>Personal phone</dt>
              <dd>{e.personal.personalPhone ?? '—'}</dd>
              <dt>Current address</dt>
              <dd>{e.personal.address || '—'}</dd>
              <dt>Permanent address</dt>
              <dd>{e.personal.permanentAddress || '—'}</dd>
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
          </dl>
        </section>
      )}

      {pay && (
        <section className="card" aria-labelledby="bank-title">
          <div className="card-head">
            <h2 id="bank-title" className="t-h3">
              Bank account
            </h2>
            <Link href={`/hr/employees/${e.id}?tab=pay`} className="text-[13px]">
              Edit in Pay
            </Link>
          </div>
          <dl className="dl p-5">
            <dt>Bank</dt>
            <dd>{[pay.bankName, pay.bankBranch].filter(Boolean).join(', ') || '—'}</dd>
            <dt>Account name</dt>
            <dd>{pay.accountName || '—'}</dd>
            <dt>Account number</dt>
            <dd>{pay.accountNumber || '—'}</dd>
          </dl>
        </section>
      )}
    </>
  );
}
