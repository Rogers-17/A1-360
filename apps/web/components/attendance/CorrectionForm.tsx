'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CORRECTION_REASONS, CORRECTION_TYPE_LABELS, CORRECTION_TYPES } from '@a1/core/attendance/labels';
import { Field } from '@/components/ui/Field';
import { Toast } from '@/components/ui/Toast';
import { postJson, type FieldErrors } from '@/lib/client-api';
import { clock } from '@/lib/attendance-labels';

type Scan = { id: number; kind: 'in' | 'out' | null; at: string };
type Props = {
  day: string;
  scans: Scan[];
  /** request: the person asks for themselves. direct: a supervisor or HR corrects someone. */
  mode: { kind: 'request' } | { kind: 'direct'; employeeId: number; name: string };
};

type CType = (typeof CORRECTION_TYPES)[number];
const NEEDS_TIME: CType[] = ['add_in', 'add_out', 'change_time'];
const NEEDS_SCAN: CType[] = ['change_time', 'void_scan'];

/** "Ask for a correction" (or make one). The scan itself is never changed; the correction sits beside it. */
export function CorrectionForm({ day, scans, mode }: Props) {
  const router = useRouter();
  const types = CORRECTION_TYPES.filter((t) => !NEEDS_SCAN.includes(t) || scans.length > 0);
  const [type, setType] = useState<CType>(types[0] ?? 'add_in');
  const [scanId, setScanId] = useState(String(scans[0]?.id ?? ''));
  const [time, setTime] = useState('');
  const [reasonCode, setReasonCode] = useState<keyof typeof CORRECTION_REASONS>('forgot_in');
  const [note, setNote] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');

  const submit = async () => {
    setMessage('');
    setBusy(true);
    const body = { day, type, scanId: NEEDS_SCAN.includes(type) ? Number(scanId) : null, time: NEEDS_TIME.includes(type) ? time : '', reasonCode, note };
    const result =
      mode.kind === 'request' ? await postJson('/api/v1/attendance/me/corrections', body) : await postJson('/api/v1/attendance/corrections', { ...body, employeeId: mode.employeeId });
    setBusy(false);
    if (!result.ok) {
      setErrors(result.fields);
      if (Object.keys(result.fields).length === 0) setMessage(result.message);
      return;
    }
    setErrors({});
    setTime('');
    setNote('');
    setToast(mode.kind === 'request' ? 'Your request was sent. You’ll see the answer here.' : 'The correction was recorded.');
    router.refresh();
  };

  return (
    <form
      className="flex flex-col gap-4 border-t border-line p-5"
      aria-label={mode.kind === 'request' ? 'Ask for a correction' : `Correct ${mode.name}’s attendance`}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <h3 className="t-h3">{mode.kind === 'request' ? 'Ask for a correction' : 'Correct this day'}</h3>
      {message && (
        <div className="alert alert-danger" role="alert">
          {message}
        </div>
      )}
      <div className="fgrid">
        <Field name="cType" label="What needs correcting" error={errors.type}>
          {(a11y) => (
            <select className="select" value={type} onChange={(e) => setType(e.target.value as CType)} {...a11y}>
              {types.map((t) => (
                <option key={t} value={t}>
                  {CORRECTION_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          )}
        </Field>
        {NEEDS_SCAN.includes(type) && (
          <Field name="cScan" label="Which scan" error={errors.scanId}>
            {(a11y) => (
              <select className="select" value={scanId} onChange={(e) => setScanId(e.target.value)} {...a11y}>
                {scans.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.kind === 'out' ? 'Check-out' : 'Check-in'} at {clock(s.at)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
        {NEEDS_TIME.includes(type) && (
          <Field name="cTime" label={type === 'change_time' ? 'Correct time' : 'Time'} error={errors.time}>
            {(a11y) => <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} {...a11y} />}
          </Field>
        )}
        <Field name="cReason" label="Reason" error={errors.reasonCode}>
          {(a11y) => (
            <select className="select" value={reasonCode} onChange={(e) => setReasonCode(e.target.value as keyof typeof CORRECTION_REASONS)} {...a11y}>
              {Object.entries(CORRECTION_REASONS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field name="cNote" label="Note" error={errors.note ?? errors.day} hint={`Optional unless the reason is Other. ${note.length}/500`} className="wide">
          {(a11y) => <textarea className="textarea" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} {...a11y} />}
        </Field>
      </div>
      <div className="flex justify-end">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Sending…' : mode.kind === 'request' ? 'Send request' : 'Record correction'}
        </button>
      </div>
      {toast && <Toast message={toast} onClose={() => setToast('')} />}
    </form>
  );
}
