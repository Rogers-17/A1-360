'use client';

import { useEffect, useId, useRef, useState } from 'react';

type Props = {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  danger?: boolean;
  /** Shows a "Reason" box (optional, or 'required': 3 characters at least); its text is passed to onConfirm. */
  askReason?: boolean | 'required';
  busy?: boolean;
  error?: string;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
};

/**
 * A confirm step before a change that can't be undone from the screen.
 * Uses the native <dialog>, which keeps focus inside and closes on Escape.
 */
export function ConfirmDialog({ open, title, body, confirmLabel, danger, askReason, busy, error, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [reason, setReason] = useState('');
  // A fresh, empty reason each time the dialog opens (React's "adjust state on a prop change").
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setReason('');
  }
  const required = askReason === 'required';
  const reasonOk = !required || reason.trim().length >= 3;
  const titleId = useId();
  const bodyId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="modal"
      role="alertdialog"
      aria-labelledby={titleId}
      aria-describedby={bodyId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
    >
      <div className="flex flex-col gap-3 p-5">
        <h2 id={titleId} className="t-h2">
          {title}
        </h2>
        <p id={bodyId} className="text-sm text-ink-2">
          {body}
        </p>
        {askReason && (
          <label className="field">
            {required ? 'Reason (required)' : 'Reason (optional)'}
            <textarea className="textarea" rows={2} maxLength={300} required={required} value={reason} onChange={(e) => setReason(e.target.value)} />
            <span className="hint">Recorded in the audit log.</span>
          </label>
        )}
        {error && (
          <div className="alert alert-danger" role="alert">
            {error}
          </div>
        )}
      </div>
      <div className="dialog-foot">
        <button type="button" className="btn btn-outline" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button
          type="button"
          className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
          onClick={() => onConfirm(reason.trim())}
          disabled={busy || !reasonOk}
        >
          {busy ? 'Working…' : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
