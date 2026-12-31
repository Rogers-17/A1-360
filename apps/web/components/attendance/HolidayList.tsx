'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { HolidayView } from '@a1/core/services';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field, TextField } from '@/components/ui/Field';
import { Toast } from '@/components/ui/Toast';
import { deleteJson, postJson } from '@/lib/client-api';
import { formatDate } from '@/lib/format';

type Props = { year: number; holidays: HolidayView[]; canManage: boolean };

/** Public holidays: nobody is marked absent on them. Managed with the leave settings. */
export function HolidayList({ year, holidays, canManage }: Props) {
  const router = useRouter();
  const [day, setDay] = useState('');
  const [name, setName] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<HolidayView | null>(null);
  const [removeError, setRemoveError] = useState('');
  const [toast, setToast] = useState('');

  const add = async () => {
    setFields({});
    if (!day) return setFields({ day: 'Choose the day.' });
    if (name.trim().length < 2) return setFields({ name: 'Name the holiday.' });
    setBusy(true);
    const result = await postJson('/api/v1/attendance/holidays', { day, name: name.trim() });
    setBusy(false);
    if (!result.ok) return setFields(Object.keys(result.fields).length ? result.fields : { day: result.message });
    setDay('');
    setName('');
    setToast('The holiday was added.');
    router.refresh();
  };

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    const result = await deleteJson(`/api/v1/attendance/holidays/${removing.day}`);
    setBusy(false);
    if (!result.ok) return setRemoveError(result.message);
    setRemoving(null);
    setToast('The holiday was removed.');
    router.refresh();
  };

  return (
    <>
      {canManage && (
        <form
          className="toolbar"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <Field name="holiday-day" label="Day" error={fields.day}>
            {(a11y) => <input className="input" type="date" value={day} onChange={(e) => setDay(e.target.value)} {...a11y} />}
          </Field>
          <TextField name="holiday-name" label="Name" value={name} onChange={setName} error={fields.name} maxLength={80} wrapClassName="grow" placeholder="e.g. Independence Day" />
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Add holiday
          </button>
        </form>
      )}
      {holidays.length === 0 ? (
        <EmptyState title={`No holidays entered for ${year}.`}>{canManage && 'Add each public holiday so nobody is marked absent on it.'}</EmptyState>
      ) : (
        <ul>
          {holidays.map((h) => (
            <li key={h.day} className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3 last:border-b-0">
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-medium">{h.name}</span>
                <span className="text-xs text-ink-3">
                  {formatDate(h.day)}
                  {h.addedBy && ` · added by ${h.addedBy}`}
                </span>
              </span>
              {canManage && (
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => (setRemoveError(''), setRemoving(h))} aria-label={`Remove ${h.name}`}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={removing !== null}
        title="Remove this holiday?"
        body={removing ? `${removing.name} (${formatDate(removing.day)}) will count as a normal day again; anyone who did not check in that day will show as absent.` : ''}
        confirmLabel="Remove"
        danger
        busy={busy}
        error={removeError}
        onConfirm={remove}
        onCancel={() => setRemoving(null)}
      />
      {toast && <Toast message={toast} onClose={() => setToast('')} />}
    </>
  );
}
