import { describe, expect, it } from 'vitest';
import type { MyAttendance, RollCall, RollCallRow } from '@a1/core/services';
import { exceptionsToday, greeting, headerActions, hrKpis, longDate, personalFigures, quickActions } from '../lib/home';

const row = (name: string, status: RollCallRow['status'], extra: Partial<RollCallRow> = {}): RollCallRow => ({
  employeeId: name.length,
  userId: name,
  name,
  staffId: 'A1-000',
  department: null,
  photoUpdatedAt: null,
  status,
  firstIn: null,
  lastOut: null,
  stillIn: false,
  late: false,
  leftEarly: false,
  method: null,
  ...extra,
});

const can = (...codes: string[]) => (code: string) => codes.includes(code);

describe('home greeting', () => {
  it('greets by the time in Monrovia (UTC+0)', () => {
    expect(greeting(new Date('2027-01-01T08:00:00Z'))).toBe('Good morning');
    expect(greeting(new Date('2027-01-01T13:30:00Z'))).toBe('Good afternoon');
    expect(greeting(new Date('2027-01-01T19:00:00Z'))).toBe('Good evening');
    expect(longDate(new Date('2027-01-01T08:00:00Z'))).toBe('Friday 1 January 2027');
  });
});

describe('personal figures', () => {
  it('counts on-time days among the days worked, and corrections still waiting', () => {
    const a = {
      month: '2027-01',
      days: [
        { day: '2027-01-04', status: 'present', late: false },
        { day: '2027-01-05', status: 'late', late: true },
        { day: '2027-01-06', status: 'half_day', late: false },
        { day: '2027-01-07', status: 'absent', late: false },
        { day: '2027-01-08', status: 'rest', late: false },
      ],
      totals: { late: 1 },
      corrections: [{ status: 'requested' }, { status: 'approved' }],
      today: { day: '2027-01-08', status: 'not_in_yet', checkedIn: false, firstIn: null, lastScanAt: null },
    } as unknown as MyAttendance;
    expect(personalFigures(a)).toMatchObject({ onTime: 2, worked: 3, late: 1, waiting: 1, checkedIn: false, today: 'Not in yet', month: 'January' });
  });
});

describe('HR figures and exceptions', () => {
  it('counts present against those expected, and shows corrections when the viewer can review them', () => {
    const r = { counts: { total: 10, in: 6, late: 2, absent: 1, leave: 1, out: 2 } } as RollCall;
    const kpis = hrKpis(r, 3);
    expect(kpis[0]).toMatchObject({ value: '6 of 8', note: '2 late · 1 on leave · 1 not in' });
    expect(kpis[3]).toMatchObject({ label: 'Corrections waiting', value: '3' });
    expect(hrKpis(r, null)[3]).toMatchObject({ label: 'On leave today', value: '1' });
  });

  it('lists not-in first, then late, then leave, and leaves out people on time', () => {
    const list = exceptionsToday([
      row('Bea', 'leave_paid'),
      row('Cal', 'present'),
      row('Dee', 'present', { late: true }),
      row('Abe', 'not_in_yet'),
      row('Eve', 'present', { leftEarly: true }),
      row('Fay', 'rest'),
    ]);
    expect(list.map((r) => `${r.name}:${r.shown}`)).toEqual(['Abe:not_in_yet', 'Dee:late', 'Bea:leave_paid', 'Eve:present']);
  });
});

describe('home actions', () => {
  it('offers only built screens the person may open', () => {
    expect(quickActions(can('clock_in_out'), true).map((a) => a.href)).toEqual(['/check-in', '/attendance', '/profile/card', '/profile']);
    expect(quickActions(can('clock_in_out'), false).map((a) => a.href)).toEqual(['/profile']);
    expect(quickActions(can('manage_employees', 'view_attendance_records', 'manage_users'), false).map((a) => a.href)).toEqual([
      '/hr/employees/new',
      '/hr/attendance',
      '/settings/users/new',
      '/profile',
    ]);
  });

  it('leads with the role’s main action and keeps Check in beside it', () => {
    expect(headerActions(can('manage_employees', 'clock_in_out'), true)).toEqual({
      primary: { label: 'Add employee', href: '/hr/employees/new' },
      secondary: { label: 'Check in', href: '/check-in' },
    });
    expect(headerActions(can('clock_in_out'), true)).toEqual({ primary: { label: 'Check in', href: '/check-in' }, secondary: null });
    expect(headerActions(can(), false)).toEqual({ primary: null, secondary: null });
  });
});
