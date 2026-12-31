'use client';

import type { EmployeeDetail } from '@a1/core/services';
import { Field, TextField } from '@/components/ui/Field';
import type { FieldErrors } from '@/lib/client-api';
import { CONTRACT_LABELS } from '@/lib/people-labels';

type Contract = EmployeeDetail['contract'];
export type ContractValues = { [K in keyof Contract]: string } & { hrNotes: string };

export const contractValuesOf = (contract: Contract, hrNotes: string): ContractValues => ({
  contractType: contract.contractType,
  contractEndsOn: contract.contractEndsOn ?? '',
  probationEndsOn: contract.probationEndsOn ?? '',
  workLocation: contract.workLocation,
  qualification: contract.qualification,
  workExperience: contract.workExperience,
  hrNotes,
});

/** HR's employment terms for one person. HR notes are seen by HR only. */
export function ContractFieldset({ values: v, onChange, errors }: { values: ContractValues; onChange: (next: ContractValues) => void; errors: FieldErrors }) {
  const set = (key: keyof ContractValues) => (value: string) => onChange({ ...v, [key]: value });
  return (
    <div className="fgrid">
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
  );
}
