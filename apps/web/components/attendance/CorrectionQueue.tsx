'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { CorrectionView } from '@a1/core/services';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Toast } from '@/components/ui/Toast';
import { postJson } from '@/lib/client-api';
import { clock } from '@/lib/attendance-labels';
import { formatDate, formatDateTime } from '@/lib/format';

type Props = { corrections: CorrectionView[]; status: 'requested' | 'approved' | 'rejected' };

/** What a correction changes, in one line. */
export function correctionChange(c: CorrectionView): string {
  const scan = c.scan ? `${c.scan.kind === 'out' ? 'check-out' : 'check-in'} at ${clock(c.scan.at)}` : null;
  if (c.type === 'add_in' || c.type === 'add_out') return `${c.typeLabel} at ${clock(c.newTime)}`;
  if (c.type === 'change_time') return `Move the ${scan ?? 'scan'} to ${clock(c.newTime)}`;
  if (c.type === 'void_scan') return `Cancel the ${scan ?? 'scan'}`;
  return c.typeLabel;
}

/** The corrections queue (canvas Attendance → corrections): approve, or reject with a reason. */
export function CorrectionQueue({ corrections, status }: Props) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [rejecting, setRejecting] = useState<CorrectionView | null>(null);
  const [error, setError] = useState('');
  const [rowError, setRowError] = useState<{ id: number; message: string } | null>(null);
  const [toast, setToast] = useState('');

  const approve = async (c: CorrectionView) => {
    setBusyId(c.id);
    setRowError(null);
    const result = await postJson(`/api/v1/attendance/corrections/${c.id}/approve`, {});
    setBusyId(null);
    if (!result.ok) return setRowError({ id: c.id, message: result.message });
    setToast(`Approved for ${c.employee.name}.`);
    router.refresh();
  };

  const reject = async (reason: string) => {
    if (!rejecting) return;
    setBusyId(rejecting.id);
    const result = await postJson(`/api/v1/attendance/corrections/${rejecting.id}/reject`, { reason });
    setBusyId(null);
    if (!result.ok) return setError(result.fields.reason ?? result.message);
    setToast(`Rejected for ${rejecting.employee.name}.`);
    setRejecting(null);
    router.refresh();
  };

  if (corrections.length === 0) {
    return <EmptyState title={status === 'requested' ? 'Nothing is waiting for a decision.' : status === 'approved' ? 'No approved corrections yet.' : 'No rejected corrections.'} />;
  }

  return (
    <>
      <ul>
        {corrections.map((c) => (
          <li key={c.id} className="flex flex-wrap items-start gap-3 border-b border-line px-5 py-4 last:border-b-0">
            <span className="flex min-w-0 flex-1 flex-col gap-1" style={{ flexBasis: 260 }}>
              <span className="flex flex-wrap items-center gap-2">
                <Link href={`/hr/employees/${c.employee.id}?tab=attendance&month=${c.day.slice(0, 7)}&day=${c.day}`} className="font-semibold">
                  {c.employee.name}
                </Link>
                <span className="badge no-dot mono">{c.employee.staffId}</span>
                {c.status === 'approved' && <span className="chip ok">Approved</span>}
                {c.status === 'rejected' && <span className="chip bad">Rejected</span>}
              </span>
              <span className="text-sm">
                {formatDate(c.day)} · {correctionChange(c)}
              </span>
              <span className="text-[13px] text-ink-3">
                {c.reasonLabel}
                {c.note && ` — “${c.note}”`}
              </span>
              <span className="text-xs text-ink-3">
                Asked {formatDateTime(c.createdAt)}
                {c.requestedBy && ` by ${c.requestedBy}`}
                {c.decidedAt && ` · decided ${formatDateTime(c.decidedAt)}${c.decidedBy ? ` by ${c.decidedBy}` : ''}`}
              </span>
              {c.rejectReason && <span className="text-[13px] text-danger">Reason: {c.rejectReason}</span>}
              {rowError?.id === c.id && (
                <span className="err" role="alert">
                  {rowError.message}
                </span>
              )}
            </span>
            {c.status === 'requested' && (
              <span className="flex gap-2">
                <button type="button" className="btn btn-outline btn-sm" disabled={busyId !== null} onClick={() => (setError(''), setRejecting(c))}>
                  Reject
                </button>
                <button type="button" className="btn btn-primary btn-sm" disabled={busyId !== null} onClick={() => approve(c)}>
                  {busyId === c.id ? 'Approving…' : 'Approve'}
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      <ConfirmDialog
        open={rejecting !== null}
        title="Reject this correction?"
        body={rejecting ? `${rejecting.employee.name}, ${formatDate(rejecting.day)}: ${correctionChange(rejecting)}. They will see your reason.` : ''}
        confirmLabel="Reject"
        danger
        askReason="required"
        busy={busyId !== null}
        error={error}
        onConfirm={reject}
        onCancel={() => setRejecting(null)}
      />
      {toast && <Toast message={toast} onClose={() => setToast('')} />}
    </>
  );
}
