'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { DepartmentView } from '@a1/core/services';
import { TextField } from '@/components/ui/Field';
import { patchJson, postJson, type FieldErrors } from '@/lib/client-api';

/** Create a department, or rename, reorder or close one. */
export function DepartmentForm({ department }: { department?: DepartmentView }) {
  const router = useRouter();
  const editing = Boolean(department);
  const [name, setName] = useState(department?.name ?? '');
  const [position, setPosition] = useState(department ? String(department.position) : '');
  const [isActive, setIsActive] = useState(department?.isActive ?? true);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setMessage('');
    if (!name.trim()) {
      setErrors({ name: 'Give the department a name.' });
      return;
    }
    setBusy(true);
    const common = { name, ...(position.trim() !== '' ? { position: Number(position) } : {}) };
    const result = editing
      ? await patchJson(`/api/v1/departments/${department!.id}`, { ...common, isActive })
      : await postJson('/api/v1/departments', common);
    setBusy(false);
    if (!result.ok) {
      setErrors(result.fields);
      if (Object.keys(result.fields).length === 0) setMessage(result.message);
      return;
    }
    router.push('/hr/departments');
    router.refresh();
  };

  return (
    <form
      className="card max-w-[720px]"
      aria-label={editing ? 'Edit department' : 'New department'}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="card-head">
        <h2 className="t-h3">{editing ? 'Edit department' : 'New department'}</h2>
        <Link href="/hr/departments" className="btn btn-ghost btn-sm">
          All departments
        </Link>
      </div>
      {message && (
        <div className="alert alert-danger m-5 mb-0" role="alert">
          {message}
        </div>
      )}
      <div className="fgrid p-5">
        <TextField name="name" label="Name (required)" value={name} onChange={setName} error={errors.name} maxLength={80} placeholder="Field operations" />
        <TextField
          name="position"
          label="Position in the list"
          inputMode="numeric"
          value={position}
          onChange={(v) => setPosition(v.replace(/\D/g, ''))}
          error={errors.position}
          hint={editing ? undefined : 'Leave blank to add it at the end.'}
        />
        {editing && (
          <label className="check-row wide">
            <input type="checkbox" className="check" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            <span>
              Still in use
              <span className="hint block">
                Closing it keeps it on the records of {department!.headcount} {department!.headcount === 1 ? 'person' : 'people'}, but it can’t be chosen for anyone new.
              </span>
            </span>
          </label>
        )}
      </div>
      <div className="dialog-foot">
        <Link href="/hr/departments" className="btn btn-outline">
          Cancel
        </Link>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save department'}
        </button>
      </div>
    </form>
  );
}
