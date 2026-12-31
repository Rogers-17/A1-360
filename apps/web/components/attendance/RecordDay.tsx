'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import type { CorrectionView } from '@a1/core/services';
import { CORRECTION_REASONS } from '@a1/core/attendance/labels';
import { Toast } from '@/components/ui/Toast';
import { postJson, type FieldErrors } from '@/lib/client-api';
import { longDate } from '@/lib/format';

type Reason = keyof typeof CORRECTION_REASONS;
type Mode = 'in' | 'out' | 'edit';

const TITLES: Record<Mode, string> = { in: 'Sign in', out: 'Sign out', edit: 'Change times' };

/** "08:05" from a stored time. Monrovia keeps GMT, so the UTC clock is the local one. */
const hhmm = (iso: string | null) => (iso ? iso.slice(11, 16) : '');

type Props = {
  employeeId: number;
  name: string;
  day: string;
  isToday: boolean;
  firstIn: string | null;
  lastOut: string | null;
  mode: Mode;
};

/**
 * HR → Attendance, one person's day (Rogers, 31 Dec 2026, as in SmartSchool):
 * sign them in or out by hand, or change the times. Saved at once as an HR
 * correction with a reason; the scans themselves are never changed.
 */
export function RecordDay({ employeeId, name, day, isToday, firstIn, lastOut, mode }: Props) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [inTime, setInTime] = useState('');
  const [outTime, setOutTime] = useState('');
  const [reason, setReason] = useState<Reason | ''>('');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const start = () => {
    const now = new Date().toISOString();
    setInTime(mode === 'in' && isToday ? hhmm(now) : hhmm(firstIn));
    setOutTime(mode === 'out' && isToday ? hhmm(now) : hhmm(lastOut));
    setReason('');
    setNote('');
    setErrors({});
    setMessage('');
    setOpen(true);
  };

  const save = async () => {
    // Only the times that changed are sent, so an unchanged one is left alone.
    const sendIn = mode !== 'out' && inTime !== hhmm(firstIn) ? inTime : '';
    const sendOut = mode !== 'in' && outTime !== hhmm(lastOut) ? outTime : '';
    if (!sendIn && !sendOut) return setErrors(mode === 'out' ? { out: 'Give the sign-out time.' } : { in: mode === 'in' ? 'Give the sign-in time.' : 'Change a time first.' });
    if (!reason) return setErrors({ reasonCode: 'Choose a reason.' });
    if (reason === 'other' && note.trim().length < 3) return setErrors({ note: 'Say what happened.' });
    setBusy(true);
    setMessage('');
    const result = await postJson<{ corrections: CorrectionView[] }>('/api/v1/attendance/corrections/day', { employeeId, day, in: sendIn, out: sendOut, reasonCode: reason, note });
    setBusy(false);
    if (!result.ok) {
      setErrors(result.fields);
      if (Object.keys(result.fields).length === 0) setMessage(result.message);
      return;
    }
    setOpen(false);
    setToast(`${name}’s day was updated. It shows as recorded by HR, with your name in the audit log.`);
    router.refresh();
  };

  return (
    <>
      <button type="button" className="btn btn-outline btn-sm" onClick={start}>
        {TITLES[mode]}
      </button>
      <dialog ref={ref} className="modal w-[min(520px,calc(100vw-32px))]!" aria-labelledby={titleId} onClose={() => setOpen(false)}>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <div className="dialog-body gap-3.5!">
            <h2 id={titleId} className="t-h2">
              {TITLES[mode]} · {name}
            </h2>
            <p className="t-sm muted-2 m-0">{longDate(day)}. Saved at once as an HR correction; the original scans stay on record.</p>
            {message && (
              <div className="alert alert-danger" role="alert">
                {message}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              {mode !== 'out' && (
                <label className="field">
                  Sign-in time *
                  <input className={`input${errors.in ? ' is-invalid' : ''}`} type="time" value={inTime} onChange={(e) => setInTime(e.target.value)} aria-invalid={Boolean(errors.in)} />
                  {errors.in && <span className="err">{errors.in}</span>}
                </label>
              )}
              {mode !== 'in' && (
                <label className="field">
                  Sign-out time{mode === 'out' ? ' *' : ''}
                  <input className={`input${errors.out ? ' is-invalid' : ''}`} type="time" value={outTime} onChange={(e) => setOutTime(e.target.value)} aria-invalid={Boolean(errors.out)} />
                  {errors.out && <span className="err">{errors.out}</span>}
                </label>
              )}
            </div>
            {errors.time && <span className="err">{errors.time}</span>}
            <label className="field">
              Reason *
              <select className={`select${errors.reasonCode ? ' is-invalid' : ''}`} value={reason} onChange={(e) => setReason(e.target.value as Reason)} aria-invalid={Boolean(errors.reasonCode)}>
                <option value="">Choose a reason</option>
                {Object.entries(CORRECTION_REASONS).map(([value, text]) => (
                  <option key={value} value={value}>
                    {text}
                  </option>
                ))}
              </select>
              {errors.reasonCode && <span className="err">{errors.reasonCode}</span>}
            </label>
            <label className="field">
              Details {reason === 'other' ? '*' : '(optional)'}
              <textarea className={`textarea${errors.note ? ' is-invalid' : ''}`} rows={3} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} aria-invalid={Boolean(errors.note)} />
              {errors.note && <span className="err">{errors.note}</span>}
            </label>
          </div>
          <div className="dialog-foot">
            <button type="button" className="btn btn-outline" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </form>
      </dialog>
      {toast && <Toast title="Saved" message={toast} onClose={() => setToast('')} />}
    </>
  );
}
