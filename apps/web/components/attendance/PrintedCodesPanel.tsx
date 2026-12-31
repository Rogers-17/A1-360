'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { PrintedCodeView } from '@a1/core/services';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field, TextField } from '@/components/ui/Field';
import { Toast } from '@/components/ui/Toast';
import { postJson } from '@/lib/client-api';
import { formatDate } from '@/lib/format';

const STATUS_CHIP = { active: 'chip ok', expired: 'chip', stopped: 'chip bad' } as const;
const STATUS_LABEL = { active: 'Working', expired: 'Expired', stopped: 'Stopped' } as const;

/** Printed codes: a fallback for a site with no tablet. They work anywhere until stopped or expired. */
export function PrintedCodesPanel({ codes, today }: { codes: PrintedCodeView[]; today: string }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [place, setPlace] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState<PrintedCodeView | null>(null);
  const [stopError, setStopError] = useState('');
  const [toast, setToast] = useState('');

  const create = async () => {
    setFields({});
    setBusy(true);
    const result = await postJson<{ code: PrintedCodeView }>('/api/v1/attendance/printed-codes', { place, validUntil });
    setBusy(false);
    if (!result.ok) return setFields(Object.keys(result.fields).length ? result.fields : { place: result.message });
    setAdding(false);
    setPlace('');
    setValidUntil('');
    router.push(`/hr/check-in-codes/print/${result.data.code.id}`);
  };

  const stop = async (reason: string) => {
    if (!stopping) return;
    setBusy(true);
    const result = await postJson(`/api/v1/attendance/printed-codes/${stopping.id}/stop`, { reason });
    setBusy(false);
    if (!result.ok) return setStopError(result.message);
    setStopping(null);
    setToast('The code was stopped. Scans of it are refused from now on.');
    router.refresh();
  };

  return (
    <section className="card" aria-labelledby="printed-title">
      <div className="card-head">
        <div className="flex flex-col gap-0.5">
          <h2 id="printed-title" className="t-h3">
            Printed codes
          </h2>
          <span className="text-[13px] text-ink-3">For a site without a tablet. One code per place; making a new one stops the old one.</span>
        </div>
        {!adding && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setAdding(true)}>
            Make a printed code
          </button>
        )}
      </div>
      <p className="border-b border-line bg-warning-bg px-5 py-3 text-[13px] text-warning" role="note">
        A printed code does not check where the phone is. Someone who photographs it can check in from anywhere until it is stopped or expires. Keep it short-lived, and stop it at once if it leaks.
      </p>
      {adding && (
        <form
          className="toolbar"
          aria-label="Make a printed code"
          onSubmit={(e) => {
            e.preventDefault();
            void create();
          }}
        >
          <TextField name="code-place" label="Where it will hang" value={place} onChange={setPlace} error={fields.place} maxLength={80} placeholder="e.g. Buchanan site office" wrapClassName="grow" />
          <Field name="code-until" label="Last day it works" error={fields.validUntil} hint="A month or less is safest.">
            {(a11y) => <input className="input" type="date" min={today} value={validUntil} onChange={(e) => setValidUntil(e.target.value)} {...a11y} />}
          </Field>
          <span className="flex gap-2">
            <button type="button" className="btn btn-ghost" onClick={() => setAdding(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              Make and print
            </button>
          </span>
        </form>
      )}
      {codes.length === 0 ? (
        <EmptyState title="No printed codes." />
      ) : (
        <ul>
          {codes.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3 last:border-b-0">
              <span className="flex min-w-0 flex-1 flex-col gap-0.5" style={{ flexBasis: 220 }}>
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{c.place}</span>
                  <span className="badge no-dot">v{c.version}</span>
                  <span className={STATUS_CHIP[c.status]}>{STATUS_LABEL[c.status]}</span>
                </span>
                <span className="text-xs text-ink-3">
                  {c.status === 'stopped' && c.stoppedAt ? `Stopped ${formatDate(c.stoppedAt.slice(0, 10))}` : `Works until ${formatDate(c.validUntil)}`} · {c.scans} {c.scans === 1 ? 'scan' : 'scans'}
                  {c.createdBy && ` · made by ${c.createdBy}`}
                </span>
              </span>
              {c.status === 'active' && (
                <span className="flex flex-wrap gap-2">
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => (setStopError(''), setStopping(c))}>
                    Stop
                  </button>
                  <Link href={`/hr/check-in-codes/print/${c.id}`} className="btn btn-outline btn-sm">
                    Print
                  </Link>
                </span>
              )}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={stopping !== null}
        title="Stop this printed code?"
        body={stopping ? `The code for ${stopping.place} stops working at once. Take the printed sheet down.` : ''}
        confirmLabel="Stop the code"
        danger
        askReason
        busy={busy}
        error={stopError}
        onConfirm={stop}
        onCancel={() => setStopping(null)}
      />
      {toast && <Toast message={toast} onClose={() => setToast('')} />}
    </section>
  );
}
