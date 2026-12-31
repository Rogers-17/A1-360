'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import type { CorrectionView } from '@a1/core/services';
import { CORRECTION_REASONS } from '@a1/core/attendance/labels';
import { Toast } from '@/components/ui/Toast';
import { postJson, type FieldErrors } from '@/lib/client-api';

type Reason = keyof typeof CORRECTION_REASONS;

type Props = {
  /** The days that can be corrected, newest first: value YYYY-MM-DD and a label like "Wed 30 December · Absent". */
  days: { value: string; label: string }[];
  /** The day chosen when the dialog opens. */
  initialDay: string | null;
  label: string;
  className: string;
};

/** "Ask for a correction" (canvas MyAttendance dialog): a day, a reason, the correct times and details, sent to HR. */
export function AskCorrection({ days, initialDay, label, className }: Props) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [day, setDay] = useState('');
  const [reason, setReason] = useState<Reason | ''>('');
  const [inTime, setInTime] = useState('');
  const [outTime, setOutTime] = useState('');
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
    setDay(initialDay && days.some((d) => d.value === initialDay) ? initialDay : (days[0]?.value ?? ''));
    setReason('');
    setInTime('');
    setOutTime('');
    setNote('');
    setErrors({});
    setMessage('');
    setOpen(true);
  };

  const send = async () => {
    if (!reason) return setErrors({ reasonCode: 'Choose a reason.' });
    if (reason === 'other' && note.trim().length < 3) return setErrors({ note: 'Tell HR what happened.' });
    setBusy(true);
    setMessage('');
    const result = await postJson<{ corrections: CorrectionView[] }>('/api/v1/attendance/me/corrections/day', { day, in: inTime, out: outTime, reasonCode: reason, note });
    setBusy(false);
    if (!result.ok) {
      setErrors(result.fields);
      if (Object.keys(result.fields).length === 0) setMessage(result.message);
      return;
    }
    const refs = result.data.corrections.map((c) => `COR-${String(c.id).padStart(4, '0')}`).join(' and ');
    const when = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
    setOpen(false);
    setToast(`${refs} for ${when} sent to HR.`);
    router.refresh();
  };

  if (days.length === 0) return null;

  return (
    <>
      <button type="button" className={className} onClick={start}>
        {label}
      </button>
      <dialog ref={ref} className="modal w-[min(520px,calc(100vw-32px))]!" aria-labelledby={titleId} onClose={() => setOpen(false)}>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <div className="dialog-body gap-3.5!">
            <h2 id={titleId} className="t-h2">
              Ask for a correction
            </h2>
            <p className="t-sm muted-2 m-0">Your supervisor or HR checks it. Your record changes only if they approve it.</p>
            {message && (
              <div className="alert alert-danger" role="alert">
                {message}
              </div>
            )}
            <label className="field">
              Which day? *
              <select className="select" value={day} onChange={(e) => setDay(e.target.value)} aria-invalid={Boolean(errors.day)}>
                {days.map((d) => (
                  <option key={d.value} value={d.value}>
                    {d.label}
                  </option>
                ))}
              </select>
              {errors.day && <span className="err">{errors.day}</span>}
            </label>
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
            <div className="grid grid-cols-2 gap-3">
              <label className="field">
                Correct clock-in
                <input className={`input${errors.in ? ' is-invalid' : ''}`} type="time" value={inTime} onChange={(e) => setInTime(e.target.value)} aria-invalid={Boolean(errors.in)} />
                {errors.in && <span className="err">{errors.in}</span>}
              </label>
              <label className="field">
                Correct clock-out
                <input className={`input${errors.out ? ' is-invalid' : ''}`} type="time" value={outTime} onChange={(e) => setOutTime(e.target.value)} aria-invalid={Boolean(errors.out)} />
                {errors.out && <span className="err">{errors.out}</span>}
              </label>
            </div>
            <label className="field">
              Details {reason === 'other' ? '*' : '(optional)'}
              <textarea
                className={`textarea${errors.note ? ' is-invalid' : ''}`}
                rows={3}
                maxLength={500}
                placeholder="For example: I went straight to the customer’s site; my supervisor knew."
                value={note}
                onChange={(e) => setNote(e.target.value)}
                aria-invalid={Boolean(errors.note)}
              />
              {errors.note && <span className="err">{errors.note}</span>}
              <span className="hint">A job number or the name of who was with you helps.</span>
            </label>
          </div>
          <div className="dialog-foot">
            <button type="button" className="btn btn-outline" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Sending…' : 'Send to HR'}
            </button>
          </div>
        </form>
      </dialog>
      {toast && <Toast title="Correction sent" message={toast} onClose={() => setToast('')} />}
    </>
  );
}
