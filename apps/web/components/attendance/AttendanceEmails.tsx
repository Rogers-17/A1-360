'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { AttendanceEmailView } from '@a1/core/services';
import { Field, TextField } from '@/components/ui/Field';
import { Toast } from '@/components/ui/Toast';
import { patchJson, postJson, type FieldErrors } from '@/lib/client-api';
import { formatDateTime } from '@/lib/format';

const TITLES = { check_in: 'Check-in email', absence: 'Absence email' } as const;

/**
 * Attendance emails (card on Check-in codes, as Rogers decided): the email a
 * person gets when they sign in, and the daily absence list. Templates are
 * plain text with only the listed {{variables}}.
 */
export function AttendanceEmails({ emails, absenceAt }: { emails: AttendanceEmailView[]; absenceAt: string | null }) {
  return (
    <section className="card" aria-labelledby="em-t">
      <div className="card-head">
        <h2 id="em-t" className="t-h3">
          Attendance emails
        </h2>
      </div>
      {emails.map((e) => (
        <EmailRule key={e.kind} email={e} absenceAt={absenceAt} />
      ))}
      <p className="t-xs muted m-0 px-5 pb-3.5">Emails go out after the scan is saved and never slow it down. Anything in double braces that is not listed is sent as typed.</p>
    </section>
  );
}

function EmailRule({ email: e, absenceAt }: { email: AttendanceEmailView; absenceAt: string | null }) {
  const router = useRouter();
  const [draft, setDraft] = useState({ enabled: e.enabled, subject: e.subject, body: e.body });
  const [fields, setFields] = useState<FieldErrors>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const dirty = draft.enabled !== e.enabled || draft.subject !== e.subject || draft.body !== e.body;
  const id = `em-${e.kind}`;

  const save = async () => {
    setBusy(true);
    setError('');
    const result = await patchJson(`/api/v1/attendance/emails/${e.kind}`, draft);
    setBusy(false);
    if (!result.ok) {
      setFields(result.fields);
      return setError(Object.keys(result.fields).length ? '' : result.message);
    }
    setFields({});
    setToast(`${TITLES[e.kind]} saved.`);
    router.refresh();
  };

  const test = async () => {
    setBusy(true);
    setError('');
    const result = await postJson<{ sentTo: string }>(`/api/v1/attendance/emails/${e.kind}/test`, draft);
    setBusy(false);
    if (!result.ok) {
      setFields(result.fields);
      return setError(Object.keys(result.fields).length ? '' : result.message);
    }
    setToast(`A test was sent to ${result.data.sentTo}.`);
  };

  return (
    <form
      className="rule"
      aria-labelledby={`${id}-t`}
      onSubmit={(ev) => {
        ev.preventDefault();
        void save();
      }}
    >
      <span id={`${id}-t`} className="t-sm font-semibold">
        {TITLES[e.kind]}
      </span>
      {e.kind === 'check_in' ? (
        <label className="sw">
          <input type="checkbox" checked={draft.enabled} onChange={(ev) => setDraft({ ...draft, enabled: ev.target.checked })} aria-describedby={`${id}-hint`} />
          <span className="tr" aria-hidden="true" />
          {draft.enabled ? 'On' : 'Off'}
        </label>
      ) : null}
      <span id={`${id}-hint`} className="t-sm muted-2">
        {e.kind === 'check_in'
          ? 'Sent to the person each time they sign in, by phone or staff card.'
          : absenceAt
            ? `Sent to supervisors and HR at ${absenceAt} on working days. The list of people and a link to HR → Attendance are added under your message.`
            : 'Off: set a send time under Absence email in the rules above. The list of people and a link are added under your message.'}
      </span>
      <TextField name={`${id}-subject`} label="Subject" value={draft.subject} onChange={(subject) => setDraft({ ...draft, subject })} error={fields.subject} maxLength={150} />
      <Field name={`${id}-body`} label="Message" error={fields.body} hint={`You can use ${e.variables.map((v) => `{{${v}}}`).join(', ')}.`}>
        {(a11y) => <textarea className="textarea" rows={5} value={draft.body} maxLength={4000} onChange={(ev) => setDraft({ ...draft, body: ev.target.value })} {...a11y} />}
      </Field>
      <span className="t-xs muted">
        Sent {e.sentCount} · Failed {e.failedCount}
        {e.lastFailedAt ? ` (last ${formatDateTime(e.lastFailedAt)})` : ''}
        {e.updatedBy && e.updatedAt ? ` · Changed by ${e.updatedBy}, ${formatDateTime(e.updatedAt)}` : ''}
      </span>
      {error && (
        <span className="err" role="alert">
          {error}
        </span>
      )}
      <span className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => void test()}>
          Send a test to me
        </button>
        {dirty && (
          <>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setDraft({ enabled: e.enabled, subject: e.subject, body: e.body })}>
              Discard
            </button>
            <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
              Save
            </button>
          </>
        )}
      </span>
      {toast && <Toast message={toast} onClose={() => setToast('')} />}
    </form>
  );
}
