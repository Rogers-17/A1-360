'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import type { PrintedCodeView } from '@a1/core/services';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Toast } from '@/components/ui/Toast';
import { postJson } from '@/lib/client-api';
import { formatDate } from '@/lib/format';

const STATUS = {
  active: { label: 'Active', cls: 'b-success' },
  expired: { label: 'Expired', cls: 'b-brand' },
  stopped: { label: 'Stopped', cls: 'b-danger' },
} as const;

/** Canvas Check-in codes → "Printable codes": every version, with stop and print for the working one. */
export function PrintedCodesPanel({ codes }: { codes: PrintedCodeView[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [stopping, setStopping] = useState<PrintedCodeView | null>(null);
  const [stopError, setStopError] = useState('');
  const [toast, setToast] = useState('');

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

  const actions = (c: PrintedCodeView) =>
    c.status === 'active' && (
      <span className="inline-flex gap-1">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => (setStopError(''), setStopping(c))}>
          Stop
        </button>
        <Link href={`/hr/check-in-codes/print/${c.id}`} className="btn btn-outline btn-sm">
          Print
        </Link>
      </span>
    );

  return (
    <section className="card" aria-labelledby="pc-t">
      <div className="card-head">
        <h2 id="pc-t" className="t-h2">
          Printable codes
        </h2>
        <span className="t-sm muted">Use only when a screen is down</span>
      </div>
      {codes.length === 0 ? (
        <p className="t-sm muted m-0 px-5 py-4">No printable codes yet.</p>
      ) : (
        <>
          <div className="tscroll cardable">
            <table className="dt" style={{ minWidth: 680 }}>
              <thead>
                <tr>
                  <th scope="col">Version</th>
                  <th scope="col">Place</th>
                  <th scope="col">Made by</th>
                  <th scope="col">Made on</th>
                  <th scope="col">Valid until</th>
                  <th scope="col">Scans</th>
                  <th scope="col">Status</th>
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {codes.map((c) => (
                  <tr key={c.id}>
                    <th scope="row">v{c.version}</th>
                    <td>{c.place}</td>
                    <td>{c.createdBy ?? '—'}</td>
                    <td>{formatDate(c.createdAt.slice(0, 10))}</td>
                    <td>{formatDate(c.validUntil)}</td>
                    <td>{c.scans}</td>
                    <td>
                      <span className={`badge ${STATUS[c.status].cls}`}>{STATUS[c.status].label}</span>
                    </td>
                    <td className="text-right">{actions(c)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="rcards">
            {codes.map((c) => (
              <div key={c.id} className="rcard rcard-col">
                <span className="flex justify-between gap-2">
                  <strong className="t-sm">
                    v{c.version} · {c.place}
                  </strong>
                  <span className={`badge ${STATUS[c.status].cls}`}>{STATUS[c.status].label}</span>
                </span>
                <span className="t-xs muted">
                  Until {formatDate(c.validUntil)}
                  {c.createdBy && ` · made by ${c.createdBy}`}
                </span>
                {actions(c)}
              </div>
            ))}
          </div>
        </>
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
        onConfirm={(reason) => void stop(reason)}
        onCancel={() => setStopping(null)}
      />
      {toast && <Toast message={toast} onClose={() => setToast('')} />}
    </section>
  );
}

/** The page's "Make a new printable code" button and dialog. Making one stops the place's working code. */
export function MakePrintedCode({ codes, today }: { codes: PrintedCodeView[]; today: string }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const places = [...new Set(codes.map((c) => c.place))];
  const active = codes.find((c) => c.status === 'active' && c.place.trim().toLowerCase() === place.trim().toLowerCase());

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const make = async () => {
    setFields({});
    setBusy(true);
    const result = await postJson<{ code: PrintedCodeView }>('/api/v1/attendance/printed-codes', { place, validUntil });
    setBusy(false);
    if (!result.ok) return setFields(Object.keys(result.fields).length ? result.fields : { place: result.message });
    setOpen(false);
    router.push(`/hr/check-in-codes/print/${result.data.code.id}`);
  };

  return (
    <>
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => {
          setPlace(places[0] ?? '');
          setValidUntil('');
          setFields({});
          setOpen(true);
        }}
      >
        Make a new printable code
      </button>
      <dialog ref={ref} className="modal" aria-labelledby={titleId} onClose={() => setOpen(false)}>
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void make();
          }}
        >
          <div className="dialog-body gap-3.5!">
            <h2 id={titleId} className="t-h2">
              Make a new printable code
            </h2>
            <label className="field">
              Place
              <input className={`input${fields.place ? ' is-invalid' : ''}`} list={listId} maxLength={80} value={place} onChange={(e) => setPlace(e.target.value)} placeholder="e.g. Head office" />
              <datalist id={listId}>
                {places.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
              {fields.place && <span className="err">{fields.place}</span>}
            </label>
            <label className="field">
              Valid until *
              <input className={`input${fields.validUntil ? ' is-invalid' : ''}`} type="date" min={today} value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
              {fields.validUntil && <span className="err">{fields.validUntil}</span>}
              <span className="hint">Keep it short: a photo of the sheet works anywhere until this date.</span>
            </label>
            {active && (
              <div className="warn-line" role="note">
                <strong>v{active.version} stops working as soon as you make this code.</strong> Print the new sheet and replace the one at {active.place} straight away.
              </div>
            )}
          </div>
          <div className="dialog-foot">
            <button type="button" className="btn btn-outline" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              Make code and print
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
