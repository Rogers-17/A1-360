/**
 * Attendance rules that need no database: how a day reads, lateness to the
 * minute, door and printed codes, the payroll CSV, and input checks.
 */
import { describe, expect, it } from 'vitest';
import {
  attendanceEmailInput,
  atTime,
  cardScanInput,
  EMAIL_DEFAULTS,
  renderTemplate,
  checkDoorCode,
  checkStaffMac,
  checkInUrl,
  correctionInput,
  csvCell,
  csvLine,
  daysOfMonth,
  doorToken,
  effectiveEvents,
  isDay,
  isLate,
  MONTH_CSV_HEADER,
  monthTotals,
  parseCode,
  staffToken,
  printedCodeInput,
  screenInput,
  splitName,
  summariseDays,
  weekdayOf,
  windowOf,
  type CorrectionFact,
  type DayContext,
  type ScanFact,
} from '../src/attendance';
import { latenessPolicy } from '../src/settings/policy';

const lateness = latenessPolicy('08:00', '15');
const ctx = (over: Partial<DayContext> = {}): DayContext => ({
  today: '2026-12-16',
  restDays: [6],
  holidays: new Map(),
  lateness,
  workdayEndMinutes: null,
  halfDayMinutes: null,
  employedFrom: '2026-01-05',
  employedUntil: null,
  ...over,
});
const scan = (id: number, kind: 'in' | 'out', day: string, hhmm: string): ScanFact => ({ id, kind, at: atTime(day, hhmm) });
const fix = (id: number, f: Omit<CorrectionFact, 'id' | 'decidedAt'> & { decidedAt?: Date }): CorrectionFact => ({ id, decidedAt: new Date(2026, 11, 20, 0, 0, id), ...f });

describe('time helpers', () => {
  it('reads Monday as 0 and Sunday as 6, and lists a month', () => {
    expect(weekdayOf('2026-12-14')).toBe(0);
    expect(weekdayOf('2026-12-20')).toBe(6);
    expect(daysOfMonth('2026-02')).toHaveLength(28);
    expect(daysOfMonth('2028-02')).toHaveLength(29);
  });
  it('accepts only real days', () => {
    expect(isDay('2026-12-31')).toBe(true);
    expect(isDay('2026-02-30')).toBe(false);
    expect(isDay('31/12/2026')).toBe(false);
  });
});

describe('lateness', () => {
  it('is judged to the minute: 08:15 on time, 08:16 late', () => {
    expect(isLate(atTime('2026-12-14', '08:15'), lateness)).toBe(false);
    expect(isLate(new Date('2026-12-14T08:15:59Z'), lateness)).toBe(false);
    expect(isLate(atTime('2026-12-14', '08:16'), lateness)).toBe(true);
  });
  it('is not judged when the policy is unreadable', () => {
    const off = latenessPolicy('8 o’clock', '15');
    expect(off.judged).toBe(false);
    expect(isLate(atTime('2026-12-14', '11:00'), off)).toBe(false);
  });
});

describe('a day, worked out from scans and corrections', () => {
  it('keeps the day before when a later day is read (the Palm Nova rebuild bug)', () => {
    const scans = [scan(1, 'in', '2026-12-14', '07:55'), scan(2, 'out', '2026-12-14', '17:00'), scan(3, 'in', '2026-12-15', '08:30')];
    const [mon, tue] = summariseDays(['2026-12-14', '2026-12-15'], scans, [], ctx());
    expect(mon).toMatchObject({ status: 'present', minutes: 545, noCheckOut: false });
    expect(tue).toMatchObject({ status: 'late', noCheckOut: true });
  });

  it('reads absent, not in yet, rest day, holiday, upcoming and not employed', () => {
    const days = ['2026-12-01', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-13', '2026-12-25'];
    const out = summariseDays(days, [], [], ctx({ holidays: new Map([['2026-12-25', 'Christmas Day']]), employedFrom: '2026-12-02' }));
    expect(out.map((d) => d.status)).toEqual(['not_employed', 'absent', 'not_in_yet', 'upcoming', 'rest', 'upcoming']);
    const past = summariseDays(['2026-12-25'], [], [], ctx({ today: '2026-12-28', holidays: new Map([['2026-12-25', 'Christmas Day']]) }));
    expect(past[0]).toMatchObject({ status: 'holiday', holidayName: 'Christmas Day' });
  });

  it('stops counting the days after someone leaves', () => {
    const out = summariseDays(['2026-12-10', '2026-12-11'], [], [], ctx({ employedUntil: '2026-12-10' }));
    expect(out.map((d) => d.status)).toEqual(['absent', 'not_employed']);
  });

  it('applies corrections on top of the scans without changing them', () => {
    const scans = [scan(1, 'in', '2026-12-14', '09:10'), scan(2, 'in', '2026-12-14', '09:12')];
    const corrections = [
      fix(1, { type: 'change_time', day: '2026-12-14', scanId: 1, newTime: atTime('2026-12-14', '08:05') }),
      fix(2, { type: 'void_scan', day: '2026-12-14', scanId: 2, newTime: null }),
      fix(3, { type: 'add_out', day: '2026-12-14', scanId: null, newTime: atTime('2026-12-14', '17:05') }),
    ];
    const events = effectiveEvents(scans, corrections);
    expect(events.map((e) => [e.kind, e.at.toISOString().slice(11, 16), e.corrected])).toEqual([
      ['in', '08:05', true],
      ['out', '17:05', true],
    ]);
    const [day] = summariseDays(['2026-12-14'], scans, corrections, ctx());
    expect(day).toMatchObject({ status: 'present', minutes: 540, corrections: 3 });
    expect(scans[0]!.at.toISOString().slice(11, 16)).toBe('09:10');
  });

  it('marks leave, and flags work done while on leave', () => {
    const corrections = [fix(1, { type: 'leave_paid', day: '2026-12-14', scanId: null, newTime: null }), fix(2, { type: 'excused', day: '2026-12-15', scanId: null, newTime: null })];
    const out = summariseDays(['2026-12-14', '2026-12-15'], [scan(1, 'in', '2026-12-14', '10:00')], corrections, ctx());
    expect(out[0]).toMatchObject({ status: 'leave_paid', workedOnLeave: true });
    expect(out[1]!.status).toBe('excused');
    const t = monthTotals(out);
    expect(t).toMatchObject({ present: 0, leavePaid: 1, workedOnLeave: 1, absent: 0 });
  });

  it('does not judge lateness on a rest day', () => {
    const [sun] = summariseDays(['2026-12-13'], [scan(1, 'in', '2026-12-13', '11:00')], [], ctx({ restDays: [6] }));
    expect(sun!.status).toBe('present');
  });
});

describe('half day and left early', () => {
  const rules = ctx({ workdayEndMinutes: 17 * 60, halfDayMinutes: 4 * 60 });

  it('makes a short day a half day only once the person has checked out', () => {
    const short = [scan(1, 'in', '2026-12-14', '08:00'), scan(2, 'out', '2026-12-14', '11:59')];
    const [checkedOut] = summariseDays(['2026-12-14'], short, [], rules);
    expect(checkedOut).toMatchObject({ status: 'half_day', leftEarly: true, late: false });
    const [forgot] = summariseDays(['2026-12-14'], [short[0]!], [], rules);
    expect(forgot).toMatchObject({ status: 'present', noCheckOut: true, leftEarly: false });
    const [fourHours] = summariseDays(['2026-12-14'], [short[0]!, scan(3, 'out', '2026-12-14', '12:00')], [], rules);
    expect(fourHours!.status).toBe('present');
  });

  it('flags leaving before the workday end, to the minute', () => {
    const at = (out: string) => summariseDays(['2026-12-14'], [scan(1, 'in', '2026-12-14', '08:20'), scan(2, 'out', '2026-12-14', out)], [], rules)[0]!;
    expect(at('16:59')).toMatchObject({ status: 'late', late: true, leftEarly: true });
    expect(at('17:00')).toMatchObject({ leftEarly: false });
  });

  it('judges neither when the rules are off, and never on a rest day', () => {
    const short = [scan(1, 'in', '2026-12-14', '08:00'), scan(2, 'out', '2026-12-14', '09:00')];
    expect(summariseDays(['2026-12-14'], short, [], ctx())[0]).toMatchObject({ status: 'present', leftEarly: false });
    const sunday = [scan(1, 'in', '2026-12-13', '10:00'), scan(2, 'out', '2026-12-13', '11:00')];
    expect(summariseDays(['2026-12-13'], sunday, [], rules)[0]).toMatchObject({ status: 'present', leftEarly: false });
  });

  it('lets a marked half day stand even without scans, and counts it as half a day present', () => {
    const marked = [fix(1, { type: 'half_day', day: '2026-12-15', scanId: null, newTime: null })];
    const days = summariseDays(
      ['2026-12-14', '2026-12-15'],
      [scan(1, 'in', '2026-12-14', '08:00'), scan(2, 'out', '2026-12-14', '10:00')],
      marked,
      rules,
    );
    expect(days.map((d) => d.status)).toEqual(['half_day', 'half_day']);
    expect(monthTotals(days)).toMatchObject({ present: 1, halfDays: 2, absent: 0, leftEarly: 1 });
  });
});

describe('check-in codes', () => {
  const secret = 'unit-test-secret-0123456789abcdef0123';
  const now = new Date('2026-12-14T08:00:10Z');

  it('accepts the current and previous window, and refuses older or forged ones', () => {
    const w = windowOf(now, 20);
    const parse = (code: string) => parseCode(code) as Extract<ReturnType<typeof parseCode>, { kind: 'door' }>;
    expect(checkDoorCode(secret, parse(doorToken(secret, 3, w)), 20, now)).toBe('ok');
    expect(checkDoorCode(secret, parse(doorToken(secret, 3, w - 1)), 20, now)).toBe('ok');
    expect(checkDoorCode(secret, parse(doorToken(secret, 3, w - 2)), 20, now)).toBe('expired');
    expect(checkDoorCode(secret, parse(doorToken('another-secret-0123456789abcdef0123', 3, w)), 20, now)).toBe('forged');
    const other = parse(doorToken(secret, 4, w));
    expect(checkDoorCode(secret, { ...other, screenId: 3 }, 20, now)).toBe('forged');
  });

  it('reads a code from the check-in link the phone opens', () => {
    const code = doorToken(secret, 7, 123);
    expect(parseCode(checkInUrl('https://360.example.test/', code))).toMatchObject({ kind: 'door', screenId: 7, window: 123 });
    expect(parseCode(`p1.${'a'.repeat(32)}`)).toEqual({ kind: 'printed', token: 'a'.repeat(32) });
    expect(parseCode('https://evil.test/check-in?c=nonsense').kind).toBe('unknown');
    expect(parseCode('p1.NOTHEX').kind).toBe('unknown');
  });

  it('signs a staff card, reads staff IDs with dots, and refuses a bare or forged ID', () => {
    const card = parseCode(staffToken(secret, 'A1-001', 2));
    expect(card).toMatchObject({ kind: 'staff', staffId: 'A1-001', version: 2 });
    const staff = card as Extract<typeof card, { kind: 'staff' }>;
    expect(checkStaffMac(secret, staff)).toBe(true);
    // Another staff ID or version with the same mac is refused.
    expect(checkStaffMac(secret, { ...staff, staffId: 'A1-002' })).toBe(false);
    expect(checkStaffMac(secret, { ...staff, version: 1 })).toBe(false);
    expect(checkStaffMac('another-secret-0123456789abcdef0123', staff)).toBe(false);
    expect(parseCode(staffToken(secret, 'HQ.7', 1))).toMatchObject({ kind: 'staff', staffId: 'HQ.7', version: 1 });
    // Typing a raw staff ID is not a card.
    expect(parseCode('A1-001').kind).toBe('unknown');
    expect(parseCode('s1.A1-001.1.short').kind).toBe('unknown');
  });
});

describe('the payroll CSV', () => {
  it('keeps Palm Nova’s header word for word', () => {
    expect(MONTH_CSV_HEADER.join(',')).toBe(
      'staff_id,surname,first_name,department,days_present,days_absent,late_arrivals,days_on_leave_paid,days_on_leave_unpaid,worked_while_on_leave,total_hours,corrections',
    );
  });
  it('quotes and defuses formula cells', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
    expect(csvCell('+1')).toBe("'+1");
    expect(csvCell('Field, North')).toBe('"Field, North"');
    expect(csvCell(-3)).toBe('-3');
    expect(csvLine(['A1-001', 'Kollie', 4.5])).toBe('A1-001,Kollie,4.5');
  });
  it('splits a name into surname and first names', () => {
    expect(splitName('[Technician] Three Placeholder')).toEqual({ surname: 'Placeholder', firstName: '[Technician] Three' });
    expect(splitName('Mononym')).toEqual({ surname: 'Mononym', firstName: '' });
  });
});

describe('input checks', () => {
  const base = { day: '2026-12-14', reasonCode: 'forgot_out' };
  it('needs a time to add or move a scan, and a scan to move or remove', () => {
    expect(correctionInput.safeParse({ ...base, type: 'add_out' }).success).toBe(false);
    expect(correctionInput.safeParse({ ...base, type: 'add_out', time: '17:05' }).success).toBe(true);
    expect(correctionInput.safeParse({ ...base, type: 'void_scan' }).success).toBe(false);
    expect(correctionInput.safeParse({ ...base, type: 'change_time', scanId: 4, time: '25:00' }).success).toBe(false);
    expect(correctionInput.safeParse({ ...base, type: 'leave_paid' }).success).toBe(true);
  });
  it('needs a note when the reason is "other"', () => {
    expect(correctionInput.safeParse({ day: '2026-12-14', type: 'excused', reasonCode: 'other' }).success).toBe(false);
    expect(correctionInput.safeParse({ day: '2026-12-14', type: 'excused', reasonCode: 'other', note: 'Clinic visit' }).success).toBe(true);
  });
  it('allows only the offered rotation times, and real dates for printed codes', () => {
    expect(screenInput.safeParse({ name: 'Front door', place: 'Head office', rotationSeconds: 20 }).success).toBe(true);
    expect(screenInput.safeParse({ name: 'Front door', place: 'Head office', rotationSeconds: 5 }).success).toBe(false);
    expect(printedCodeInput.safeParse({ place: 'Site office', validUntil: '2027-02-30' }).success).toBe(false);
  });
});

describe('attendance email templates', () => {
  it('fill in only the listed variables and send anything else as typed', () => {
    const values = { name: '[Technician 3]', staff_id: 'A1-003', date: 'Monday 14 December 2026', time: '8:05 AM', status: 'On time' };
    expect(renderTemplate('check_in', 'Hi {{name}} ({{staff_id}}) {{status}} {{salary}} {{ name }} {name}', values)).toBe('Hi [Technician 3] (A1-003) On time {{salary}} {{ name }} {name}');
    // The absence email has no {{staff_id}}: it is a list.
    expect(renderTemplate('absence', '{{name}} {{staff_id}}', values)).toBe('[Technician 3] {{staff_id}}');
    expect(renderTemplate('check_in', EMAIL_DEFAULTS.check_in.subject, values)).toBe('Signed in Monday 14 December 2026 at 8:05 AM');
  });

  it('keep the subject on one line and the message within limits', () => {
    expect(attendanceEmailInput.safeParse({ subject: 'Signed in', body: 'Hello {{name}}, welcome.' }).data).toMatchObject({ enabled: false });
    const bad = attendanceEmailInput.safeParse({ subject: 'Two\nlines', body: 'x'.repeat(4001) });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues.map((i) => i.path[0])).toEqual(expect.arrayContaining(['subject', 'body']));
  });

  it('take a door screen mode and camera, door code by default', () => {
    expect(screenInput.parse({ name: 'Front door', place: 'Head office' })).toMatchObject({ mode: 'door_code', camera: 'front' });
    expect(screenInput.safeParse({ name: 'Front door', place: 'Head office', mode: 'cards' }).success).toBe(false);
    expect(cardScanInput.safeParse({ code: ' ' }).success).toBe(false);
  });
});
