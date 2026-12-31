'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import { WEEKDAYS, type PolicyKey } from '@a1/core/settings';
import type { PolicyItemView, PolicyView } from '@a1/core/services';
import { Field } from '@/components/ui/Field';
import { Icon } from '@/components/ui/Icon';
import { SaveBar } from '@/components/ui/SaveBar';
import { Toast } from '@/components/ui/Toast';
import { patchJson, type FieldErrors } from '@/lib/client-api';
import { formatDateTime } from '@/lib/format';

type Values = Partial<Record<PolicyKey, string>>;

const SAVED_TOAST =
  'Saved and written to the audit log. Log the CEO’s written OK in the Decision Register (date, item, version, approver, decision).';

const GROUP_INTRO: Record<string, string> = {
  attendance: 'When the working day starts and when a clock-in counts as late.',
  working_week: 'Tick the days people work. Unticked days are rest days, used for attendance and for counting leave days.',
  approvals: 'Amounts are in US$.',
};

function restDaySet(value: string | undefined): Set<number> {
  return new Set(
    (value ?? '')
      .split(',')
      .filter((p) => p.trim() !== '')
      .map(Number),
  );
}

/** Policy values (Palm Nova's Policy screen in the canvas layout). */
export function PolicyForm({ policy }: { policy: PolicyView }) {
  const router = useRouter();
  const items = useMemo(() => policy.groups.flatMap((g) => g.items), [policy]);
  const initial = useMemo(() => Object.fromEntries(items.map((i) => [i.key, i.value ?? ''])) as Values, [items]);
  const [saved, setSaved] = useState<Values>(initial);
  const [values, setValues] = useState<Values>(initial);
  const [confirmed, setConfirmed] = useState<Set<PolicyKey>>(new Set());
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const closeToast = useCallback(() => setToast(''), []);

  const dirty = items
    .map((i) => i.key)
    .filter((k) => (values[k] ?? '').trim() !== (saved[k] ?? '').trim() || confirmed.has(k));

  const set = (key: PolicyKey, value: string) => setValues((v) => ({ ...v, [key]: value }));
  const toggleConfirm = (key: PolicyKey) =>
    setConfirmed((c) => {
      const next = new Set(c);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const discard = () => {
    setValues(saved);
    setConfirmed(new Set());
    setErrors({});
    setMessage('');
  };

  const save = async () => {
    setMessage('');
    if (reason.trim().length < 3) {
      setErrors({ reason: 'Say why this policy is changing.' });
      return;
    }
    setBusy(true);
    const payload = Object.fromEntries(dirty.map((k) => [k, (values[k] ?? '').trim()]));
    const result = await patchJson<{ changed: PolicyKey[]; confirmed: PolicyKey[] }>('/api/v1/settings/policy', {
      values: payload,
      reason,
    });
    setBusy(false);
    if (!result.ok) {
      setErrors(result.fields);
      if (Object.keys(result.fields).length === 0 || result.fields._) setMessage(result.fields._ ?? result.message);
      return;
    }
    setSaved(values);
    setConfirmed(new Set());
    setReason('');
    setErrors({});
    setToast(SAVED_TOAST);
    router.refresh();
  };

  const status = (item: PolicyItemView) =>
    item.isDraft ? (
      <span className="flex flex-wrap items-center gap-2">
        <span className="badge b-warning">Draft — needs CEO’s written OK</span>
        <label className="check-row text-[13px]">
          <input type="checkbox" className="check" checked={confirmed.has(item.key)} onChange={() => toggleConfirm(item.key)} />
          Confirm this value as it is
        </label>
      </span>
    ) : item.updatedAt ? (
      <span className="text-xs text-ink-3">
        Set by {item.updatedBy ?? 'a removed user'}, {formatDateTime(item.updatedAt)}
      </span>
    ) : (
      <span className="badge">Not set</span>
    );

  const control = (item: PolicyItemView) => {
    const error = errors[`values.${item.key}`];
    const value = values[item.key] ?? '';
    if (item.key === 'leave_rest_days') {
      const rest = restDaySet(value);
      const toggle = (day: number) => {
        const next = new Set(rest);
        if (next.has(day)) next.delete(day);
        else next.add(day);
        set(item.key, [...next].sort((a, b) => a - b).join(','));
      };
      return (
        <div className="flex flex-col gap-2">
          <div className="days" role="group" aria-label="Working days" aria-describedby={error ? 'rest-err' : undefined}>
            {WEEKDAYS.map((day, index) => (
              <label key={day} className="day">
                <input type="checkbox" className="check" checked={!rest.has(index)} onChange={() => toggle(index)} />
                {day}
              </label>
            ))}
          </div>
          {error && (
            <span id="rest-err" className="err">
              {error}
            </span>
          )}
          {status(item)}
        </div>
      );
    }
    const hint =
      item.key === 'attendance_late_after_minutes'
        ? 'Minutes, not a time: for 30 minutes’ grace enter 30, not 08:30.'
        : item.description;
    return (
      <div className="flex flex-col gap-2">
        <Field name={item.key} label={item.label} error={error} hint={hint}>
          {(a11y) =>
            item.key === 'requisition_approval_threshold' ? (
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-ink-2" aria-hidden="true">
                  US$
                </span>
                <input className="input" inputMode="decimal" value={value} onChange={(e) => set(item.key, e.target.value)} {...a11y} />
              </div>
            ) : item.choices ? (
              <select className="select max-w-48" value={value} onChange={(e) => set(item.key, e.target.value)} {...a11y}>
                {value === '' && <option value="">Not set</option>}
                {item.choices.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            ) : (
              <input
                className="input max-w-48"
                type={item.key === 'attendance_workday_start' ? 'time' : 'text'}
                inputMode={item.key === 'attendance_late_after_minutes' ? 'numeric' : undefined}
                value={value}
                onChange={(e) => set(item.key, e.target.value)}
                {...a11y}
              />
            )
          }
        </Field>
        {status(item)}
      </div>
    );
  };

  const lateness = policy.lateness;

  return (
    <>
      {lateness.judged ? (
        <div className="alert alert-info" role="note">
          <Icon name="alert" className="ico ico-sm mt-px" />
          <span>A clock-in counts as late from {lateness.lateFrom} (Monrovia time), using the saved values below.</span>
        </div>
      ) : (
        <div className="alert alert-warning" role="alert">
          <Icon name="alert" className="ico ico-sm mt-px" />
          <span>
            Nobody is being marked late: the {lateness.problem === 'workday_start' ? 'workday start' : 'late-after minutes'} value is{' '}
            {lateness.reason === 'not_set' ? 'not set' : 'not readable'}. Set it below.
          </span>
        </div>
      )}

      <form
        className="card"
        aria-label="Policy values"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {message && (
          <div className="alert alert-danger m-5 mb-0" role="alert">
            {message}
          </div>
        )}
        {policy.groups.map((group) => (
          <div key={group.key} className="sec">
            <div>
              <h2 className="t-h3 mb-1">{group.label}</h2>
              <p className="text-sm text-ink-3">{GROUP_INTRO[group.key]}</p>
            </div>
            <div className="flex flex-col gap-5">{group.items.map((item) => <div key={item.key}>{control(item)}</div>)}</div>
          </div>
        ))}
        <div className="sec">
          <div>
            <h2 className="t-h3 mb-1">Reason</h2>
            <p className="text-sm text-ink-3">Recorded in the audit log with the old and new values.</p>
          </div>
          <div className="flex flex-col gap-3">
            <Field name="reason" label="Why is this policy changing? (required to save)" error={errors.reason}>
              {(a11y) => (
                <textarea
                  className="textarea"
                  rows={2}
                  maxLength={300}
                  placeholder="For example: CEO confirmed the working week in writing on [date]"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  {...a11y}
                />
              )}
            </Field>
            <div className="note" role="note">
              <Icon name="alert" className="ico ico-sm mt-px" />
              <span>
                The late rule, the working week and the approval threshold affect pay, leave and approvals. They need the CEO’s
                written OK, and check with a Liberian lawyer or accountant.
              </span>
            </div>
          </div>
        </div>
      </form>

      {dirty.length > 0 && <SaveBar count={dirty.length} busy={busy} onDiscard={discard} onSave={() => void save()} />}
      {toast && <Toast title="Saved" message={toast} onClose={closeToast} />}
    </>
  );
}
