import type { DayStatus } from '@a1/core/attendance';
import type { MyAttendance, RollCall, RollCallRow } from '@a1/core/services';
import { clock12, STATUS } from './attendance-labels';
import { TIME_ZONE } from './format';

/**
 * The home page (canvas RoleHome.dc.html), filled with real data only
 * (Rogers, 1 Jan 2027). Sections for modules that aren't built yet (leave,
 * payslips, requests, announcements) stay out until they exist.
 */

export type Tone = 'ok' | 'warn' | 'bad' | 'mut';
export type Kpi = { label: string; value: string; note: string; tone: Tone; href?: string };
export type Action = { label: string; href: string };

type Can = (code: string) => boolean;

/** "Good morning" by the time in Monrovia. */
export function greeting(now: Date): string {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: TIME_ZONE }).format(now));
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/** "Friday 1 January 2027". */
export const longDate = (now: Date) =>
  new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TIME_ZONE }).format(now).replace(',', '');

const WORKED: ReadonlySet<DayStatus> = new Set(['present', 'late', 'half_day', 'off_site']);
const monthName = (month: string) => new Intl.DateTimeFormat('en-GB', { month: 'long', timeZone: 'UTC' }).format(new Date(`${month}-01T12:00:00Z`));

/** The signed-in person's own figures: today, this month, corrections waiting. */
export function personalFigures(a: MyAttendance) {
  const worked = a.days.filter((d) => WORKED.has(d.status));
  const onTime = worked.filter((d) => !d.late).length;
  const waiting = a.corrections.filter((c) => c.status === 'requested').length;
  const today = a.today.checkedIn && a.today.firstIn ? `In at ${clock12(a.today.firstIn)}` : STATUS[a.today.status].label || 'Not in yet';
  return { today, checkedIn: a.today.checkedIn, onTime, worked: worked.length, late: a.totals.late, waiting, month: monthName(a.month) };
}

export function personalKpis(a: MyAttendance): Kpi[] {
  const f = personalFigures(a);
  return [
    { label: 'Today', value: f.today, note: f.checkedIn ? 'Checked in' : 'Use Check in when you arrive', tone: f.checkedIn ? 'ok' : 'mut', href: f.checkedIn ? '/attendance' : '/check-in' },
    { label: `On time in ${f.month}`, value: `${f.onTime} of ${f.worked}`, note: 'Days you came in', tone: 'mut', href: '/attendance' },
    { label: 'Late this month', value: String(f.late), note: f.late === 0 ? 'No late arrivals' : 'Arrivals after the start time', tone: f.late === 0 ? 'mut' : 'warn', href: '/attendance' },
    { label: 'My corrections', value: String(f.waiting), note: f.waiting === 0 ? 'Nothing waiting' : 'Waiting for HR', tone: f.waiting === 0 ? 'mut' : 'warn', href: '/attendance' },
  ];
}

/** HR's figures for today, within the viewer's scope (the API already applied it). */
export function hrKpis(r: RollCall, correctionsWaiting: number | null): Kpi[] {
  const c = r.counts;
  const expected = c.total - c.out;
  return [
    {
      label: 'Present today',
      value: `${c.in} of ${expected}`,
      note: [`${c.late} late`, `${c.leave} on leave`, `${c.absent} not in`].join(' · '),
      tone: c.absent > 0 ? 'warn' : 'ok',
      href: '/hr/attendance',
    },
    { label: 'Late today', value: String(c.late), note: c.late === 0 ? 'Nobody late' : 'After the start time', tone: c.late === 0 ? 'mut' : 'warn', href: '/hr/attendance?status=late' },
    { label: 'Not in yet', value: String(c.absent), note: c.absent === 0 ? 'Everyone expected is in' : 'No scan and no leave', tone: c.absent === 0 ? 'mut' : 'bad', href: '/hr/attendance?status=absent' },
    correctionsWaiting === null
      ? { label: 'On leave today', value: String(c.leave), note: 'Paid, unpaid or excused', tone: 'mut', href: '/hr/attendance?status=leave' }
      : { label: 'Corrections waiting', value: String(correctionsWaiting), note: correctionsWaiting === 0 ? 'Nothing to review' : 'Clock-time fixes to review', tone: correctionsWaiting === 0 ? 'mut' : 'warn', href: '/hr/attendance' },
  ];
}

const EXCEPTION: ReadonlySet<DayStatus> = new Set(['late', 'absent', 'not_in_yet', 'leave_paid', 'leave_unpaid', 'excused', 'half_day']);

/** Today's attendance exceptions (canvas HR home): late, not in, on leave, left early. Most urgent first. */
export function exceptionsToday(rows: ReadonlyArray<RollCallRow>, limit = 8): Array<RollCallRow & { shown: DayStatus }> {
  const rank = (s: DayStatus) => (s === 'absent' || s === 'not_in_yet' ? 0 : s === 'late' ? 1 : s === 'half_day' ? 2 : 3);
  return rows
    .map((r) => ({ ...r, shown: r.late && r.status === 'present' ? ('late' as const) : r.status }))
    .filter((r) => EXCEPTION.has(r.shown) || r.leftEarly)
    .sort((a, b) => rank(a.shown) - rank(b.shown) || a.name.localeCompare(b.name))
    .slice(0, limit);
}

/** Quick actions for built screens only, by permission. */
export function quickActions(can: Can, onRegister: boolean): Action[] {
  const all: Array<Action & { show: boolean }> = [
    { label: 'Check in', href: '/check-in', show: can('clock_in_out') && onRegister },
    { label: 'See my attendance', href: '/attendance', show: can('clock_in_out') && onRegister },
    { label: 'Show my staff card', href: '/profile/card', show: onRegister },
    { label: 'Add an employee', href: '/hr/employees/new', show: can('manage_employees') },
    { label: 'See who is in today', href: '/hr/attendance', show: can('view_attendance_records') },
    { label: 'Print check-in codes', href: '/hr/check-in-codes', show: can('manage_attendance_codes') },
    { label: 'Add a user', href: '/settings/users/new', show: can('manage_users') },
    { label: 'Check the audit log', href: '/settings/audit', show: can('view_audit_log') },
    { label: 'Update my details', href: '/profile', show: true },
  ];
  return all.filter((a) => a.show).map(({ label, href }) => ({ label, href }));
}

/** The header's buttons: the role's main action, plus Check in for staff. */
export function headerActions(can: Can, onRegister: boolean): { primary: Action | null; secondary: Action | null } {
  const checkIn = can('clock_in_out') && onRegister ? { label: 'Check in', href: '/check-in' } : null;
  const main = can('manage_employees')
    ? { label: 'Add employee', href: '/hr/employees/new' }
    : can('manage_users')
      ? { label: 'New user', href: '/settings/users/new' }
      : null;
  return main ? { primary: main, secondary: checkIn } : { primary: checkIn, secondary: null };
}
