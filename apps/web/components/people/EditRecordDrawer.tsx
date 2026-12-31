'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import type { EmployeeDetail, PeopleOptions } from '@a1/core/services';
import { Icon } from '@/components/ui/Icon';
import { patchJson, type FieldErrors } from '@/lib/client-api';
import { ContractFieldset, contractValuesOf, type ContractValues } from './ContractFieldset';
import { EmployeeFieldset, employeePayload, type EmployeeValues } from './EmployeeFieldset';

const recordValuesOf = (e: EmployeeDetail): EmployeeValues => ({
  staffId: e.staffId,
  jobTitle: e.jobTitle,
  departmentId: e.department ? String(e.department.id) : '',
  supervisorId: e.supervisor ? String(e.supervisor.id) : '',
  phone: e.phone ?? '',
  startDate: e.startDate ?? '',
});

type Props = { employee: EmployeeDetail; options: PeopleOptions; onClose: () => void; onSaved: (message: string) => void };

/**
 * The canvas "Edit record" drawer: the staff-register fields and the
 * employment terms. Each part is saved (and audited) only when it changed.
 */
export function EditRecordDrawer({ employee: e, options, onClose, onSaved }: Props) {
  const router = useRouter();
  const recordInitial = recordValuesOf(e);
  const termsInitial = contractValuesOf(e.contract, e.hrNotes ?? '');
  const [record, setRecord] = useState<EmployeeValues>(recordInitial);
  const [terms, setTerms] = useState<ContractValues>(termsInitial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const recordDirty = JSON.stringify(record) !== JSON.stringify(recordInitial);
  const termsDirty = JSON.stringify(terms) !== JSON.stringify(termsInitial);

  useEffect(() => {
    panel.current?.querySelector<HTMLElement>('input, select, textarea')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const save = async () => {
    setMessage('');
    setErrors({});
    setBusy(true);
    let saved = false;
    if (recordDirty) {
      const result = await patchJson(`/api/v1/employees/${e.id}`, employeePayload(record));
      if (!result.ok) {
        setBusy(false);
        setErrors(result.fields);
        if (Object.keys(result.fields).length === 0) setMessage(result.message);
        return;
      }
      saved = true;
    }
    if (termsDirty) {
      const result = await patchJson(`/api/v1/employees/${e.id}/contract`, terms);
      if (!result.ok) {
        setBusy(false);
        setErrors(result.fields);
        setMessage(saved ? `The staff record was saved, but not the employment terms. ${Object.keys(result.fields).length ? 'Check the highlighted fields.' : result.message}` : Object.keys(result.fields).length ? '' : result.message);
        if (saved) router.refresh();
        return;
      }
    }
    setBusy(false);
    onSaved(`${e.name}’s record was saved.`);
    router.refresh();
  };

  return (
    <>
      <button type="button" className="scrim" aria-label="Close" tabIndex={-1} onClick={() => !busy && onClose()} />
      <aside ref={panel} className="drawer" role="dialog" aria-modal="true" aria-labelledby="ed-title">
        <div className="card-head">
          <h2 id="ed-title" className="t-h2">
            Edit {e.name}
          </h2>
          <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Close" onClick={onClose} disabled={busy}>
            <Icon name="close" className="ico ico-sm" />
          </button>
        </div>
        <form
          className="flex min-h-0 flex-1 flex-col"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
            {message && (
              <div className="alert alert-danger" role="alert">
                {message}
              </div>
            )}
            <fieldset className="flex flex-col gap-3">
              <legend className="t-h3 mb-3">Staff record</legend>
              <EmployeeFieldset values={record} onChange={setRecord} errors={errors} options={options} selfId={e.id} current={{ department: e.department, supervisor: e.supervisor }} />
            </fieldset>
            <fieldset className="flex flex-col gap-3">
              <legend className="t-h3 mb-3">Employment terms</legend>
              <ContractFieldset values={terms} onChange={setTerms} errors={errors} />
            </fieldset>
            <span className="t-xs muted">Changes are saved to the audit log with your name and the time.</span>
          </div>
          <div className="dialog-foot">
            <button type="button" className="btn btn-ghost" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy || (!recordDirty && !termsDirty)}>
              {busy ? 'Saving…' : 'Save changes'}
            </button>
          </div>
        </form>
      </aside>
    </>
  );
}
