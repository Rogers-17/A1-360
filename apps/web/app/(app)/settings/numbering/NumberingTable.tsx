'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatNumber } from '@a1/core/settings';
import type { SequenceView } from '@a1/core/services';
import { Field, TextField } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { Toast } from '@/components/ui/Toast';
import { patchJson, type FieldErrors } from '@/lib/client-api';

type Draft = { prefix: string; includeYear: boolean; digits: 3 | 4 | 5; next: string; resetsYearly: boolean };

/** The numbering table and its edit drawer (canvas Numbering). */
export function NumberingTable({ sequences, year }: { sequences: SequenceView[]; year: number }) {
  const router = useRouter();
  const [editing, setEditing] = useState<SequenceView | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  const drawerRef = useRef<HTMLElement>(null);
  const opener = useRef<HTMLElement | null>(null);

  const open = (seq: SequenceView, button: HTMLElement) => {
    opener.current = button;
    setEditing(seq);
    setDraft({
      prefix: seq.prefix,
      includeYear: seq.includeYear,
      digits: (seq.digits as Draft['digits']) ?? 4,
      next: String(seq.next),
      resetsYearly: seq.resetsYearly,
    });
    setErrors({});
    setMessage('');
  };
  const close = useCallback(() => {
    setEditing(null);
    setDraft(null);
    opener.current?.focus();
  }, []);

  useEffect(() => {
    if (!editing) return;
    drawerRef.current?.querySelector<HTMLElement>('input')?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [editing, busy, close]);

  const nextNum = draft ? Number.parseInt(draft.next, 10) : NaN;
  let preview = '';
  if (draft) {
    const format = { prefix: /^[A-Z]{2,6}$/.test(draft.prefix) ? draft.prefix : '??', includeYear: draft.includeYear, digits: draft.digits };
    preview = Number.isNaN(nextNum)
      ? `${format.prefix}-${format.includeYear ? `${year}-` : ''}${'?'.repeat(format.digits)}`
      : formatNumber(format, nextNum, year);
  }

  const save = async () => {
    if (!editing || !draft) return;
    setMessage('');
    const local: FieldErrors = {};
    if (!/^[A-Z]{2,6}$/.test(draft.prefix)) local.prefix = 'Use 2 to 6 capital letters, no numbers or spaces.';
    if (Number.isNaN(nextNum)) local.nextNumber = 'Type the next number.';
    setErrors(local);
    if (Object.keys(local).length > 0) return;

    setBusy(true);
    const result = await patchJson<{ sequence: SequenceView }>(`/api/v1/settings/numbering/${editing.key}`, {
      prefix: draft.prefix,
      includeYear: draft.includeYear,
      digits: draft.digits,
      nextNumber: nextNum,
      resetsYearly: draft.resetsYearly,
    });
    setBusy(false);
    if (!result.ok) {
      setErrors(result.fields);
      if (Object.keys(result.fields).length === 0) setMessage(result.message);
      return;
    }
    setToast(`${editing.label} numbering changed and written to the audit log. Log the CEO’s OK in the Decision Register.`);
    close();
    router.refresh();
  };

  return (
    <>
      <section className="card" aria-label="Number formats">
        <div className="overflow-x-auto">
          <table className="dt" style={{ minWidth: 820 }}>
            <thead>
              <tr>
                <th scope="col">Record</th>
                <th scope="col">Pattern</th>
                <th scope="col" className="text-right">
                  Last used
                </th>
                <th scope="col">Resets</th>
                <th scope="col">Next number looks like</th>
                <th scope="col">
                  <span className="sr-only">Edit</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {sequences.map((seq) => (
                <tr key={seq.key}>
                  <td className="font-medium text-ink">{seq.label}</td>
                  <td>
                    <span className="mono">{seq.pattern}</span>
                  </td>
                  <td className="text-right">{seq.lastNumber === 0 ? <span className="text-ink-3">None yet</span> : seq.lastNumber}</td>
                  <td>{seq.resetsYearly ? 'Every 1 January (back to 1)' : 'Never'}</td>
                  <td>
                    <span className="mono">{seq.preview}</span>
                  </td>
                  <td className="text-right">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={`Edit ${seq.label} numbering`}
                      onClick={(e) => open(seq, e.currentTarget)}
                    >
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {editing && draft && (
        <>
          <button type="button" className="scrim" aria-label="Close" tabIndex={-1} onClick={() => !busy && close()} />
          <aside ref={drawerRef} className="drawer" role="dialog" aria-modal="true" aria-labelledby="nd-title">
            <div className="card-head">
              <div>
                <span className="text-xs text-ink-3">Numbering</span>
                <h2 id="nd-title" className="t-h2">
                  {editing.label}
                </h2>
              </div>
              <button type="button" className="btn btn-ghost btn-icon" aria-label="Close" onClick={close} disabled={busy}>
                <Icon name="close" />
              </button>
            </div>
            <form
              className="flex min-h-0 flex-1 flex-col"
              noValidate
              onSubmit={(e) => {
                e.preventDefault();
                void save();
              }}
            >
              <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-5">
                <div className="prev" aria-live="polite">
                  <span className="text-xs text-navy-200">The next {editing.label.toLowerCase()} will be</span>
                  <span className="mono">{preview}</span>
                </div>
                {message && (
                  <div className="alert alert-danger" role="alert">
                    {message}
                  </div>
                )}
                <TextField
                  name="prefix"
                  label="Prefix"
                  value={draft.prefix}
                  onChange={(v) => setDraft({ ...draft, prefix: v.toUpperCase().trim() })}
                  error={errors.prefix}
                  maxLength={6}
                  hint="2 to 6 capital letters. The dash is added for you."
                />
                <label className="check-row">
                  <input
                    type="checkbox"
                    className="check"
                    checked={draft.includeYear}
                    onChange={() => setDraft({ ...draft, includeYear: !draft.includeYear })}
                  />
                  Put the year in the number
                </label>
                {errors.includeYear && <span className="err">{errors.includeYear}</span>}
                <div className="grid grid-cols-2 gap-3">
                  <Field name="digits" label="Digits">
                    {(a11y) => (
                      <select
                        className="select"
                        value={draft.digits}
                        onChange={(e) => setDraft({ ...draft, digits: Number(e.target.value) as Draft['digits'] })}
                        {...a11y}
                      >
                        <option value={3}>3 digits</option>
                        <option value={4}>4 digits</option>
                        <option value={5}>5 digits</option>
                      </select>
                    )}
                  </Field>
                  <TextField
                    name="nextNumber"
                    label="Next number"
                    inputMode="numeric"
                    value={draft.next}
                    onChange={(v) => setDraft({ ...draft, next: v.replace(/\D/g, '') })}
                    error={errors.nextNumber}
                  />
                </div>
                <span className="hint">
                  Last number used: {editing.lastNumber === 0 ? 'none yet' : editing.lastNumber}. The next number must be higher, so
                  no number is ever given out twice.
                </span>
                <label className="check-row">
                  <input
                    type="checkbox"
                    className="check"
                    checked={draft.resetsYearly}
                    onChange={() => setDraft({ ...draft, resetsYearly: !draft.resetsYearly })}
                  />
                  Start again at 1 every 1 January
                </label>
                {errors.resetsYearly && <span className="err">{errors.resetsYearly}</span>}
              </div>
              <div className="dialog-foot">
                <button type="button" className="btn btn-outline" onClick={close} disabled={busy}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Saving…' : 'Save change'}
                </button>
              </div>
            </form>
          </aside>
        </>
      )}
      {toast && <Toast title="Saved" message={toast} onClose={closeToast} />}
    </>
  );
}
