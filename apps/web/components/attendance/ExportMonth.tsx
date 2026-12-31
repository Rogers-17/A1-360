'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { Icon } from '@/components/ui/Icon';
import { Toast } from '@/components/ui/Toast';
import { monthLabel, shiftMonth } from '@/lib/attendance-labels';

type Props = {
  /** This month, YYYY-MM. */
  current: string;
  /** Corrections waiting for a decision, for the warning on an unfinished month. */
  waiting: number;
  payrollColumns: readonly string[];
  registerColumns: readonly string[];
};

/** Canvas Attendance → "Export month": a month, then the payroll CSV or the daily register. */
export function ExportMonth({ current, waiting, payrollColumns, registerColumns }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(current);
  const [toast, setToast] = useState('');
  const titleId = useId();
  const months = Array.from({ length: 12 }, (_, i) => shiftMonth(current, -i));

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const name = monthLabel(month).split(' ')[0];
  const warning =
    month === current ? (waiting > 0 ? `${name} is still open and ${waiting} ${waiting === 1 ? 'correction is' : 'corrections are'} waiting. Figures may change before payroll.` : `${name} is still open. Figures may change before payroll.`) : null;
  const downloaded = (file: string) => {
    setOpen(false);
    setToast(`${file} is downloading. It holds no personal contact details.`);
  };

  return (
    <>
      <button type="button" className="btn btn-primary" onClick={() => (setMonth(current), setOpen(true))}>
        <Icon name="download" />
        Export month
      </button>
      <dialog ref={ref} className="modal w-[min(520px,calc(100vw-32px))]!" aria-labelledby={titleId} onClose={() => setOpen(false)}>
        <div className="dialog-body gap-3!">
          <h2 id={titleId} className="t-h2">
            Export attendance
          </h2>
          <label className="field">
            Month
            <select className="select" value={month} onChange={(e) => setMonth(e.target.value)}>
              {months.map((m) => (
                <option key={m} value={m}>
                  {monthLabel(m)}
                  {m === current ? ' (open, to date)' : ''}
                </option>
              ))}
            </select>
          </label>
          <span className="text-sm font-medium text-ink-2">Payroll CSV: columns in the order payroll reads them</span>
          <p className="t-xs muted m-0 leading-[18px]">{payrollColumns.join(' · ')}</p>
          <span className="text-sm font-medium text-ink-2">Daily register: one row per person per day</span>
          <p className="t-xs muted m-0 leading-[18px]">{registerColumns.join(' · ')}</p>
          {warning && <p className="m-0 text-sm text-warning">{warning}</p>}
        </div>
        <div className="dialog-foot">
          <button type="button" className="btn btn-outline" onClick={() => setOpen(false)}>
            Cancel
          </button>
          <a href={`/api/v1/attendance/register.csv?month=${month}`} className="btn btn-outline" download onClick={() => downloaded(`attendance-register-${month}.csv`)}>
            Download daily register
          </a>
          <a href={`/api/v1/attendance/month.csv?month=${month}`} className="btn btn-primary" download onClick={() => downloaded(`attendance-${month}.csv`)}>
            Download CSV
          </a>
        </div>
      </dialog>
      {toast && <Toast message={toast} onClose={() => setToast('')} />}
    </>
  );
}
