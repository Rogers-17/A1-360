'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { EmployeeDetail } from '@a1/core/services';
import { Field, TextField } from '@/components/ui/Field';
import { Toast } from '@/components/ui/Toast';
import { patchJson, type FieldErrors } from '@/lib/client-api';
import { CONTRACT_LABELS } from '@/lib/people-labels';

type Contract = EmployeeDetail['contract'];
type Values = { [K in keyof Contract]: string } & { hrNotes: string };

/** HR's employment terms for one person. HR notes are seen by HR only. */
export function ContractForm({ employeeId, contract, hrNotes }: { employeeId: number; contract: Contract; hrNotes: string }) {
  const router = useRouter();
  const initial: Values = {
    contractType: contract.contractType,
    contractEndsOn: contract.contractEndsOn ?? '',
    probationEndsOn: contract.probationEndsOn ?? '',
    workLocation: contract.workLocation,
    qualification: contract.qualification,
    workExperience: contract.workExperience,
    hrNotes,
  };
  const [v, setV] = useState<Values>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);
  const set = (key: keyof Values) => (value: string) => setV((cur) => ({ ...cur, [key]: value }));

  const save = async () => {
    setMessage('');
    setBusy(true);
    const result = await patchJson(`/api/v1/employees/${employeeId}/contract`, v);
    setBusy(false);
    if (!result.ok) {
      setErrors(result.fields);
      if (Object.keys(result.fields).length === 0) setMessage(result.message);
      return;
    }
    setErrors({});
    setToast('The employment terms were saved.');
    router.refresh();
  };

  return (
    <form
      className="card"
      aria-label="Employment terms"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="card-head">
        <h3 className="t-h3">Employment terms</h3>
      </div>
      {message && (
        <div className="alert alert-danger m-5 mb-0" role="alert">
          {message}
        </div>
      )}
      <div className="fgrid p-5">
        <Field name="contractType" label="Contract" error={errors.contractType}>
          {(a11y) => (
            <select className="select" value={v.contractType} onChange={(e) => set('contractType')(e.target.value)} {...a11y}>
              {Object.entries(CONTRACT_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <TextField name="workLocation" label="Works at" value={v.workLocation} onChange={set('workLocation')} error={errors.workLocation} maxLength={80} placeholder="Head office" />
        <TextField
          name="contractEndsOn"
          label="Contract ends"
          type="date"
          value={v.contractEndsOn}
          onChange={set('contractEndsOn')}
          error={errors.contractEndsOn}
          hint={v.contractType === 'fixed_term' ? 'Needed for a fixed-term contract.' : 'Leave blank for an open-ended contract.'}
        />
        <TextField name="probationEndsOn" label="Probation ends" type="date" value={v.probationEndsOn} onChange={set('probationEndsOn')} error={errors.probationEndsOn} />
        <Field name="qualification" label="Qualifications" error={errors.qualification} hint={`${v.qualification.length}/200`} className="wide">
          {(a11y) => <textarea className="textarea" rows={2} maxLength={200} value={v.qualification} onChange={(e) => set('qualification')(e.target.value)} {...a11y} />}
        </Field>
        <Field name="workExperience" label="Work experience" error={errors.workExperience} hint={`${v.workExperience.length}/500`} className="wide">
          {(a11y) => <textarea className="textarea" rows={3} maxLength={500} value={v.workExperience} onChange={(e) => set('workExperience')(e.target.value)} {...a11y} />}
        </Field>
        <Field name="hrNotes" label="HR notes" error={errors.hrNotes} hint={`Seen by HR only. ${v.hrNotes.length}/1000`} className="wide">
          {(a11y) => <textarea className="textarea" rows={3} maxLength={1000} value={v.hrNotes} onChange={(e) => set('hrNotes')(e.target.value)} {...a11y} />}
        </Field>
      </div>
      <div className="dialog-foot">
        <button type="submit" className="btn btn-primary" disabled={busy || !dirty}>
          {busy ? 'Saving…' : 'Save terms'}
        </button>
      </div>
      {toast && <Toast message={toast} onClose={() => setToast('')} />}
    </form>
  );
}
