'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { CorrectionView } from '@a1/core/services';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Toast } from '@/components/ui/Toast';
import { postJson } from '@/lib/client-api';
import { clock12 } from '@/lib/attendance-labels';
import { shortDay } from '@/lib/format';

/** The reference shown for a correction ("COR-0091"). */
export const correctionRef = (c: Pick<CorrectionView, 'id'>) => `COR-${String(c.id).padStart(4, '0')}`;

/** What a correction asks for, in one line (canvas "Asks for"). */
export function correctionChange(c: CorrectionView): string {
  const scan = c.scan ? `${c.scan.kind === 'out' ? 'clock-out' : 'clock-in'} at ${clock12(c.scan.at)}` : null;
  const at = c.newTime ? clock12(c.newTime) : '—';
  if (c.type === 'add_in') return `Clock-in at ${at}`;
  if (c.type === 'add_out') return `Clock-out at ${at}`;
  if (c.type === 'change_time') return `Move the ${scan ?? 'scan'} to ${at}`;
  if (c.type === 'void_scan') return `Remove the ${scan ?? 'scan'}`;
  return c.typeLabel;
}

const STATUS = {
  requested: { label: 'Waiting HR', cls: 'b-info' },
  approved: { label: 'Approved', cls: 'b-success' },
  rejected: { label: 'Rejected', cls: 'b-danger' },
} as const;

const reasonOf = (c: CorrectionView) => (c.note ? `${c.reasonLabel}: ${c.note}` : c.reasonLabel);

/** Canvas Attendance → Clock corrections: approve, or reject with a reason. */
export function CorrectionQueue({ corrections }: { corrections: CorrectionView[] }) {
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
    setToast(`${correctionRef(c)} approved. The month grid and payroll export now use the corrected time.`);
    router.refresh();
  };

  const reject = async (reason: string) => {
    if (!rejecting) return;
    setBusyId(rejecting.id);
    const result = await postJson(`/api/v1/attendance/corrections/${rejecting.id}/reject`, { reason });
    setBusyId(null);
    if (!result.ok) return setError(result.fields.reason ?? result.message);
    setToast(`${correctionRef(rejecting)} rejected. The employee sees your reason.`);
    setRejecting(null);
    router.refresh();
  };

  const who = (c: CorrectionView) => <Link href={`/hr/employees/${c.employee.id}?tab=attendance&month=${c.day.slice(0, 7)}&day=${c.day}`}>{c.employee.name}</Link>;
  const actions = (c: CorrectionView) =>
    c.status === 'requested' && (
      <span className="inline-flex gap-1.5">
        <button type="button" className="btn btn-outline btn-sm" disabled={busyId !== null} onClick={() => (setError(''), setRejecting(c))}>
          Reject…
        </button>
        <button type="button" className="btn btn-primary btn-sm" disabled={busyId !== null} onClick={() => void approve(c)}>
          {busyId === c.id ? 'Approving…' : 'Approve'}
        </button>
      </span>
    );
  const problem = (c: CorrectionView) =>
    rowError?.id === c.id && (
      <span className="err block" role="alert">
        {rowError.message}
      </span>
    );

  return (
    <>
      <div className="tscroll cardable">
        <table className="dt" style={{ minWidth: 960 }}>
          <thead>
            <tr>
              <th scope="col">Ref</th>
              <th scope="col">Employee</th>
              <th scope="col">Day</th>
              <th scope="col">Asks for</th>
              <th scope="col">Reason</th>
              <th scope="col">Status</th>
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {corrections.map((c) => (
              <tr key={c.id}>
                <td className="strong">{correctionRef(c)}</td>
                <td>{who(c)}</td>
                <td>{shortDay(c.day)}</td>
                <td>{correctionChange(c)}</td>
                <td className="min-w-[220px] whitespace-normal! py-2">
                  {reasonOf(c)}
                  {c.rejectReason && <span className="block text-[13px] text-danger">Rejected: {c.rejectReason}</span>}
                  {problem(c)}
                </td>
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
        {corrections.map((c) => (
          <div key={c.id} className="rcard rcard-col">
            <span className="flex justify-between gap-2">
              <span className="t-body font-semibold">
                {correctionRef(c)} · {who(c)}
              </span>
              <span className={`badge ${STATUS[c.status].cls}`}>{STATUS[c.status].label}</span>
            </span>
            <span className="t-sm muted">
              {shortDay(c.day)} · {correctionChange(c)}
            </span>
            <span className="t-sm">{reasonOf(c)}</span>
            {problem(c)}
            {actions(c)}
          </div>
        ))}
      </div>
      <ConfirmDialog
        open={rejecting !== null}
        title={rejecting ? `Reject ${correctionRef(rejecting)}?` : 'Reject?'}
        body="The employee sees your reason. The original scan stays as it is."
        confirmLabel="Reject correction"
        danger
        askReason="required"
        busy={busyId !== null}
        error={error}
        onConfirm={(reason) => void reject(reason)}
        onCancel={() => setRejecting(null)}
      />
      {toast && <Toast message={toast} onClose={() => setToast('')} />}
    </>
  );
}
