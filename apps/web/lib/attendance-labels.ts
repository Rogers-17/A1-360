import type { DayStatus, DaySummary } from '@a1/core/attendance';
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
  card_old: 'Replaced staff card',
  card_inactive: 'Staff card of someone who left',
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

/** Minutes after midnight as "8:15 AM". */
export const minutes12 = (minutes: number) => {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${m < 720 ? 'AM' : 'PM'}`;
};

/** "08:15" → "8:15 AM". */
export const hhmm12 = (value: string) => {
  const [h = 0, m = 0] = value.split(':').map(Number);
  return minutes12(h * 60 + m);
};

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** "Monday to Saturday; Sunday is the rest day." from rest days (Monday 0), or null when not set. */
export function workWeekLine(restDays: number[] | null): string | null {
  if (!restDays) return null;
  const working = WEEKDAYS.map((_, i) => i).filter((i) => !restDays.includes(i));
  if (working.length === 0) return null;
  const contiguous = working.every((d, i) => i === 0 || d === working[i - 1]! + 1);
  const work = working.length === 1 ? WEEKDAYS[working[0]!]! : contiguous ? `${WEEKDAYS[working[0]!]} to ${WEEKDAYS[working[working.length - 1]!]}` : working.map((d) => WEEKDAYS[d]).join(', ');
  const rest = restDays.map((d) => WEEKDAYS[d]).filter(Boolean);
  if (rest.length === 0) return `${work}.`;
  return `${work}; ${rest.length === 1 ? `${rest[0]} is the rest day` : `${rest.slice(0, -1).join(', ')} and ${rest[rest.length - 1]} are rest days`}.`;
}

/** The rules in sentences (canvas Attendance draft-rule note). */
export function rulesNote(rules: RuleNote): string {
  const l = rules.lateness;
  const parts = [
    l.judged ? `Workday starts ${minutes12(l.startMinutes)}. A first clock-in after ${minutes12(l.startMinutes + l.graceMinutes)} is late.` : ruleLine(rules),
    rules.workdayEnd ? `Leaving before ${hhmm12(rules.workdayEnd)} is left early.` : null,
    rules.halfDayHours ? `Under ${rules.halfDayHours} hours is a half day.` : null,
    workWeekLine(rules.restDays),
  ];
  return parts.filter(Boolean).join(' ');
}

/** Whether any rule in force is still a draft. */
export const anyDraft = (rules: RuleNote) => (rules.lateness.judged && rules.latenessDraft) || rules.restDaysDraft || ((rules.workdayEnd !== null || rules.halfDayHours !== null) && rules.dayRulesDraft);

export type DayKind = 'ok' | 'late' | 'out' | 'absent' | 'leave' | 'holiday' | 'weekend' | 'today' | 'future';

/** How a day reads on My attendance (canvas MyAttendance): the calendar label and colour, and the badge. */
export function dayView(d: DaySummary, today: string): { kind: DayKind; label: string; cls: string; badge: string; badgeLabel: string } {
  const v = (kind: DayKind, label: string, badge: string, badgeLabel = label) => ({ kind, label, cls: `l-${kind}`, badge, badgeLabel });
  if (d.status === 'upcoming') return v('future', '', '', 'Not yet');
  if (d.status === 'not_employed') return v('future', '', '', 'Not employed');
  if (d.status === 'rest') return v('weekend', '', '', 'Rest day');
  if (d.status === 'holiday') return v('holiday', 'Holiday', 'b-brand');
  if (d.status === 'leave_paid' || d.status === 'leave_unpaid') return v('leave', 'Leave', 'b-info', STATUS[d.status].label);
  if (d.status === 'excused') return v('leave', 'Excused', 'b-info');
  const late = d.late || d.status === 'late';
  const judged = d.status === 'not_in_yet' ? 'Not in yet' : d.status === 'half_day' ? 'Half day' : late ? 'Late' : d.status === 'off_site' ? 'Off-site' : 'On time';
  if (d.day === today) return { ...v('today', 'Today', d.status === 'not_in_yet' ? '' : late || d.status === 'half_day' ? 'b-warning' : 'b-success', judged) };
  if (d.status === 'absent' || d.status === 'not_in_yet') return v('absent', 'Absent', 'b-danger');
  if (d.noCheckOut) return v('out', 'No clock-out', 'b-warning');
  if (d.status === 'half_day') return v('late', 'Half day', 'b-warning');
  if (late) return v('late', 'Late', 'b-warning');
  return v('ok', d.status === 'off_site' ? 'Off-site' : 'On time', 'b-success');
}
