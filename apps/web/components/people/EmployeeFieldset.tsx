'use client';

import type { PeopleOptions } from '@a1/core/services';
import { Field, TextField } from '@/components/ui/Field';
import type { FieldErrors } from '@/lib/client-api';

export type EmployeeValues = {
  staffId: string;
  jobTitle: string;
  departmentId: string;
  supervisorId: string;
  phone: string;
  startDate: string;
};

export const emptyEmployee: EmployeeValues = { staffId: '', jobTitle: '', departmentId: '', supervisorId: '', phone: '', startDate: '' };

/** What the API expects for an employee block. A new record leaves the staff ID out: the server gives it. */
export const employeePayload = (v: EmployeeValues, isNew = false) => ({
  ...(isNew ? {} : { staffId: v.staffId }),
  jobTitle: v.jobTitle,
  departmentId: v.departmentId ? Number(v.departmentId) : null,
  supervisorId: v.supervisorId ? Number(v.supervisorId) : null,
  phone: v.phone,
  startDate: v.startDate,
});

type Props = {
  values: EmployeeValues;
  onChange: (next: EmployeeValues) => void;
  errors: FieldErrors;
  /** Error keys from the API carry this prefix (`employee.` when nested in an account). */
  prefix?: string;
  options: Pick<PeopleOptions, 'departments' | 'supervisors'>;
  /** The record being edited, left out of the supervisor list. */
  selfId?: number;
  /** A department or supervisor no longer offered, still shown while it is the current value. */
  current?: { department?: { id: number; name: string } | null; supervisor?: { id: number; name: string } | null };
  /** A new record: the staff ID is given automatically, so there is nothing to type. */
  isNew?: boolean;
};

/** Staff ID, job, department, supervisor, phone and start date: the staff-register fields. */
export function EmployeeFieldset({ values, onChange, errors, prefix = '', options, selfId, current, isNew = false }: Props) {
  const set = (key: keyof EmployeeValues) => (value: string) => onChange({ ...values, [key]: value });
  const err = (key: string) => errors[`${prefix}${key}`];
  const departments = [...options.departments];
  if (current?.department && !departments.some((d) => d.id === current.department!.id)) departments.push(current.department);
  const supervisors = options.supervisors.filter((s) => s.id !== selfId).map((s) => ({ id: s.id, label: `${s.name} (${s.staffId})` }));
  if (current?.supervisor && !supervisors.some((s) => s.id === current.supervisor!.id)) {
    supervisors.push({ id: current.supervisor.id, label: `${current.supervisor.name} (no longer works here)` });
  }

  return (
    <div className="fgrid">
      {isNew ? (
        <div className="field">
          <span className="t-label">Staff ID</span>
          <span className="flex min-h-10 items-center text-sm text-ink-2">Given automatically when you save (A1-001, A1-002, …).</span>
          <span className="hint">The format is set in Settings → Numbering.</span>
        </div>
      ) : (
        <TextField
          name={`${prefix}staffId`}
          label="Staff ID (required)"
          value={values.staffId}
          onChange={set('staffId')}
          error={err('staffId')}
          maxLength={30}
          autoComplete="off"
          hint="Given automatically on onboarding. Change it only to correct a mistake."
        />
      )}
      <TextField name={`${prefix}jobTitle`} label="Job title" value={values.jobTitle} onChange={set('jobTitle')} error={err('jobTitle')} maxLength={120} placeholder="Field technician" />
      <Field name={`${prefix}departmentId`} label="Department" error={err('departmentId')}>
        {(a11y) => (
          <select className="select" value={values.departmentId} onChange={(e) => set('departmentId')(e.target.value)} {...a11y}>
            <option value="">Not set</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field name={`${prefix}supervisorId`} label="Reports to" error={err('supervisorId')} hint="Their supervisor sees their records when a permission is scoped to “own team”.">
        {(a11y) => (
          <select className="select" value={values.supervisorId} onChange={(e) => set('supervisorId')(e.target.value)} {...a11y}>
            <option value="">Nobody</option>
            {supervisors.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      <TextField name={`${prefix}phone`} label="Work phone" type="tel" inputMode="tel" value={values.phone} onChange={set('phone')} error={err('phone')} maxLength={20} placeholder="+231 77 000 0000" />
      <TextField name={`${prefix}startDate`} label="Start date" type="date" value={values.startDate} onChange={set('startDate')} error={err('startDate')} />
    </div>
  );
}
