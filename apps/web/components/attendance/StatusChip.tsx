import type { DayStatus } from '@a1/core/attendance';
import { STATUS } from '@/lib/attendance-labels';

export function StatusChip({ status }: { status: DayStatus }) {
  const s = STATUS[status];
  if (!s.label) return null;
  return <span className={`chip ${s.tone}`}>{s.label}</span>;
}
