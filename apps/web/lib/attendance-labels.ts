import type { DayStatus } from '@a1/core/attendance';
import type { RuleNote } from '@a1/core/services';
import { TIME_ZONE } from './format';

/** How each day status reads, and its chip colour. */
export const STATUS: Record<DayStatus, { label: string; tone: '' | 'ok' | 'warn' | 'bad' | 'info'; cell: string }> = {
  present: { label: 'Present', tone: 'ok', cell: 'd-present' },
  late: { label: 'Late', tone: 'warn', cell: 'd-late' },
  half_day: { label: 'Half day', tone: 'warn', cell: 'd-half' },
  off_site: { label: 'Off-site', tone: 'ok', cell: 'd-present' },
  absent: { label: 'Absent', tone: 'bad', cell: 'd-absent' },
  not_in_yet: { label: 'Not in yet', tone: 'bad', cell: '' },
  leave_paid: { label: 'On leave (paid)', tone: 'info', cell: 'd-leave' },
  leave_unpaid: { label: 'On leave (unpaid)', tone: 'info', cell: 'd-leave' },
  excused: { label: 'Excused', tone: 'info', cell: 'd-leave' },
  holiday: { label: 'Holiday', tone: '', cell: 'd-off' },
  rest: { label: 'Rest day', tone: '', cell: 'd-off' },
  not_employed: { label: 'Not employed', tone: '', cell: 'd-off' },
  upcoming: { label: '', tone: '', cell: '' },
};

export const REFUSAL_LABELS: Record<string, string> = {
  code_unknown: 'Unknown code',
  code_expired: 'Code expired',
  code_stopped: 'Code stopped',
  screen_unpaired: 'Screen not set up',
  device_tied: 'Another phone',
  device_shared: 'Phone used by someone else',
  too_soon: 'Scanned twice',
};

/** "08:05" in Monrovia. */
export const clock = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: TIME_ZONE }).format(new Date(iso)) : '—';

/** "7:48 AM" in Monrovia (canvas HR → Attendance). */
export const clock12 = (iso: string) =>
  new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TIME_ZONE }).format(new Date(iso));

export const hours = (minutes: number) => (minutes === 0 ? '—' : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, '0')}m`);

/** "Work starts 08:00 · late after 08:15 (draft)", or why lateness isn't judged. */
export function ruleLine(rules: Pick<RuleNote, 'lateness' | 'latenessDraft'>): string {
  const l = rules.lateness;
  if (!l.judged) return 'Lateness is not being judged: the workday start or grace period is not set in Settings → Policy.';
  const start = `${String(Math.floor(l.startMinutes / 60)).padStart(2, '0')}:${String(l.startMinutes % 60).padStart(2, '0')}`;
  return `Work starts ${start} · late after ${l.lateFrom}${rules.latenessDraft ? ' (draft, needs the CEO’s written OK)' : ''}`;
}

/** "Work ends 17:00 · half day under 4 h (draft)", or null when neither rule is on. */
export function dayRulesLine(rules: Pick<RuleNote, 'workdayEnd' | 'halfDayHours' | 'dayRulesDraft'>): string | null {
  const parts = [rules.workdayEnd ? `left early before ${rules.workdayEnd}` : null, rules.halfDayHours ? `half day under ${rules.halfDayHours} h` : null].filter(Boolean);
  if (parts.length === 0) return null;
  return `${parts.join(' · ')}${rules.dayRulesDraft ? ' (draft, needs the CEO’s written OK)' : ''}`;
}

/** Every attendance rule in force, on one line. */
export const rulesSummary = (rules: RuleNote) => [ruleLine(rules), dayRulesLine(rules)].filter(Boolean).join(' · ');

export const monthLabel = (month: string) =>
  new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01T00:00:00Z`));

export const shiftMonth = (month: string, by: number) => {
  const d = new Date(`${month}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + by);
  return d.toISOString().slice(0, 7);
};
