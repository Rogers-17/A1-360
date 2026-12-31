import type { DayStatus } from '@a1/core/attendance';
import { STATUS } from '@/lib/attendance-labels';

const TONE = { '': '', ok: 'b-success', warn: 'b-warning', bad: 'b-danger', info: 'b-info' } as const;

/** The roll-call status badge (canvas HR → Attendance); "Present" reads "On time" there. */
export function StatusBadge({ status }: { status: DayStatus }) {
  const s = STATUS[status];
  if (!s.label) return null;
  return <span className={`badge ${TONE[s.tone]}`}>{status === 'present' ? 'On time' : s.label}</span>;
}
