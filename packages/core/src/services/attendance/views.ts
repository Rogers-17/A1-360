import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import type { PermissionMap } from '../../auth/permissions';
import { can } from '../../auth/permissions';
import { MONTH_CSV_HEADER, REGISTER_CSV_HEADER, csvLine, splitName } from '../../attendance/csv';
import { DAY_CODES, effectiveEvents, isCheckedIn, monthTotals, summariseDays, type DayStatus, type DaySummary, type MonthTotals } from '../../attendance/days';
import { dayOf, daysOfMonth, monthOf, nextDay, startOfDay, timeOfDay } from '../../attendance/time';
import type { LatenessPolicy } from '../../settings/policy';
import { notFound, RuleError } from '../errors';
import {
  attendancePolicy,
  attendanceScope,
  contextFor,
  employedBetween,
  employeeFactsSelect,
  holidaysBetween,
  loadFacts,
  METHOD_LABELS,
  photoOf,
  type AttendanceCode,
  type EmployeeFacts,
} from './common';
import { correctionsOf, type CorrectionView } from './corrections';

type Viewer = { userId: string; permissions: PermissionMap };

export type RuleNote = {
  lateness: LatenessPolicy;
  latenessDraft: boolean;
  restDays: number[] | null;
  restDaysDraft: boolean;
  /** "17:00", or null when "Left early" is not judged. */
  workdayEnd: string | null;
  /** Hours under which a day is a half day, or null when off. */
  halfDayHours: number | null;
  dayRulesDraft: boolean;
};

export type ScanView = {
  id: number;
  at: string;
  result: 'accepted' | 'refused';
  kind: 'in' | 'out' | null;
  method: string | null;
  place: string | null;
  refusedReason: string | null;
  lateReason: string | null;
  /** Removed or moved by an approved correction. */
  voided: boolean;
  correctedTo: string | null;
};

export type PersonMonth = {
  employee: { id: number; userId: string; name: string; staffId: string; department: string | null; photoUpdatedAt: string | null };
  month: string;
  days: DaySummary[];
  totals: MonthTotals;
  scans: ScanView[];
  corrections: CorrectionView[];
  rules: RuleNote;
};

export type MyAttendance = PersonMonth & {
  today: { day: string; status: DayStatus; checkedIn: boolean; firstIn: string | null; lastScanAt: string | null };
};

const rulesOf = (p: Awaited<ReturnType<typeof attendancePolicy>>): RuleNote => ({
  lateness: p.lateness,
  latenessDraft: p.latenessDraft,
  restDays: p.restDays,
  restDaysDraft: p.restDaysDraft,
  workdayEnd: p.workdayEndMinutes === null ? null : `${String(Math.floor(p.workdayEndMinutes / 60)).padStart(2, '0')}:${String(p.workdayEndMinutes % 60).padStart(2, '0')}`,
  halfDayHours: p.halfDayMinutes === null ? null : p.halfDayMinutes / 60,
  dayRulesDraft: p.dayRulesDraft,
});

/** The month asked for, or this month; never later than this month. */
function monthOrNow(month: string | undefined, today: string): string {
  const current = monthOf(today);
  if (!month) return current;
  if (month > current) throw new RuleError(400, 'invalid_input', 'That month hasn’t started yet.', { month: 'That month hasn’t started yet.' });
  return month;
}

async function personMonth(db: PrismaClient, e: EmployeeFacts, month: string, today: string): Promise<PersonMonth> {
  const days = daysOfMonth(month);
  const from = days[0]!;
  const to = days[days.length - 1]!;
  const [policy, holidays, facts, scans, corrections] = await Promise.all([
    attendancePolicy(db),
    holidaysBetween(db, from, to),
    loadFacts(db, [e.id], from, to),
    db.attendanceScan.findMany({
      where: { employeeId: e.id, at: { gte: startOfDay(from), lt: startOfDay(nextDay(to)) } },
      orderBy: { at: 'desc' },
      select: {
        id: true,
        at: true,
        result: true,
        kind: true,
        method: true,
        refusedReason: true,
        lateReason: true,
        doorScreen: { select: { place: true } },
        printedCode: { select: { place: true } },
      },
    }),
    correctionsOf(db, e.id, from, to),
  ]);
  const f = facts.get(e.id)!;
  const summaries = summariseDays(days, f.scans, f.corrections, contextFor(e, policy, holidays, today));
  const voided = new Set(f.corrections.filter((c) => c.type === 'void_scan').map((c) => c.scanId));
  const moved = new Map(f.corrections.filter((c) => c.type === 'change_time' && c.newTime).map((c) => [c.scanId, c.newTime!.toISOString()]));
  return {
    employee: { id: e.id, userId: e.userId, name: e.user.name, staffId: e.staffId, department: e.department?.name ?? null, photoUpdatedAt: photoOf(e) },
    month,
    days: summaries,
    totals: monthTotals(summaries),
    scans: scans.map((s) => ({
      id: s.id,
      at: s.at.toISOString(),
      result: s.result,
      kind: s.kind,
      method: s.method ? METHOD_LABELS[s.method] : null,
      place: s.doorScreen?.place ?? s.printedCode?.place ?? null,
      refusedReason: s.refusedReason,
      lateReason: s.lateReason,
      voided: voided.has(s.id),
      correctedTo: moved.get(s.id) ?? null,
    })),
    corrections,
    rules: rulesOf(policy),
  };
}

/** My attendance (canvas MyAttendance). */
export async function myAttendance(db: PrismaClient, userId: string, month: string | undefined, now: Date): Promise<MyAttendance> {
  const today = dayOf(now);
  const e = await db.employee.findUnique({ where: { userId }, select: employeeFactsSelect });
  if (!e) throw new RuleError(409, 'not_on_register', 'You are not on the staff register, so there is no attendance to show. Ask HR.');
  const view = await personMonth(db, e, monthOrNow(month, today), today);
  const facts = (await loadFacts(db, [e.id], today, today)).get(e.id)!;
  const todaySummary = view.month === monthOf(today) ? view.days.find((d) => d.day === today) : undefined;
  const lastScan = facts.scans[facts.scans.length - 1];
  return {
    ...view,
    today: {
      day: today,
      status: todaySummary?.status ?? 'not_in_yet',
      checkedIn: isCheckedIn(effectiveEvents(facts.scans, facts.corrections)),
      firstIn: todaySummary?.firstIn ?? null,
      lastScanAt: lastScan?.at.toISOString() ?? null,
    },
  };
}

/** One person's month on their staff record, within the viewer's scope (404 outside it). */
export async function employeeAttendance(
  db: PrismaClient,
  viewer: Viewer,
  employeeId: number,
  month: string | undefined,
  now: Date,
): Promise<PersonMonth & { canCorrect: boolean }> {
  const today = dayOf(now);
  const scope = attendanceScope(viewer.permissions, viewer.userId, 'view_attendance_records');
  const e = scope ? await db.employee.findFirst({ where: { AND: [{ id: employeeId }, scope] }, select: employeeFactsSelect }) : null;
  if (!e) throw notFound('That person is not on the register (or not in your team).');
  const correctScope = attendanceScope(viewer.permissions, viewer.userId, 'correct_attendance');
  const canCorrect =
    e.userId !== viewer.userId && !!correctScope && !!(await db.employee.findFirst({ where: { AND: [{ id: e.id }, correctScope] }, select: { id: true } }));
  return { ...(await personMonth(db, e, monthOrNow(month, today), today)), canCorrect };
}

async function peopleInScope(db: PrismaClient, viewer: Viewer, code: AttendanceCode, from: string, to: string, departmentId?: number): Promise<EmployeeFacts[]> {
  const scope = attendanceScope(viewer.permissions, viewer.userId, code);
  if (!scope) return [];
  const where: Prisma.EmployeeWhereInput = { AND: [scope, employedBetween(from, to), departmentId ? { departmentId } : {}] };
  return db.employee.findMany({ where, select: employeeFactsSelect, orderBy: { user: { name: 'asc' } } });
}

export type RollCallRow = {
  employeeId: number;
  userId: string;
  name: string;
  staffId: string;
  department: string | null;
  photoUpdatedAt: string | null;
  status: DayStatus;
  firstIn: string | null;
  lastOut: string | null;
  stillIn: boolean;
  late: boolean;
  leftEarly: boolean;
  method: string | null;
};

export type RollCall = {
  date: string;
  isToday: boolean;
  rows: RollCallRow[];
  counts: { total: number; in: number; late: number; absent: number; leave: number; out: number };
  rules: RuleNote;
};

const GROUP: Record<'in' | 'late' | 'absent' | 'leave' | 'out', DayStatus[]> = {
  in: ['present', 'late', 'half_day', 'off_site'],
  late: ['late'],
  absent: ['absent', 'not_in_yet'],
  leave: ['leave_paid', 'leave_unpaid', 'excused'],
  out: ['holiday', 'rest'],
};

/** What the roll-call says for a check-in that HR added by hand (Rogers, 31 Dec 2026). */
export const RECORDED_BY_HR = 'Recorded by HR';

/** Who is in on a day (canvas Attendance → today's roll-call). Corrected figures, never raw scans. */
export async function rollCall(
  db: PrismaClient,
  viewer: Viewer,
  query: { date?: string; departmentId?: number; status?: keyof typeof GROUP },
  now: Date,
): Promise<RollCall> {
  const today = dayOf(now);
  const date = query.date ?? today;
  if (date > today) throw new RuleError(400, 'invalid_input', 'That day hasn’t happened yet.', { date: 'That day hasn’t happened yet.' });
  const [people, policy, holidays] = await Promise.all([
    peopleInScope(db, viewer, 'view_attendance_records', date, date, query.departmentId),
    attendancePolicy(db),
    holidaysBetween(db, date, date),
  ]);
  const facts = await loadFacts(
    db,
    people.map((p) => p.id),
    date,
    date,
  );
  // How each check-in scan was made, for the "Where" column.
  const scanMethods = new Map<number, string>();
  if (people.length > 0) {
    const ins = await db.attendanceScan.findMany({
      where: { employeeId: { in: people.map((p) => p.id) }, result: 'accepted', kind: 'in', at: { gte: startOfDay(date), lt: startOfDay(nextDay(date)) } },
      select: { id: true, method: true },
    });
    for (const s of ins) if (s.method) scanMethods.set(s.id, METHOD_LABELS[s.method]);
  }
  /** The first check-in as it counts: a scan's method, "time corrected" when HR moved it, or "Recorded by HR" when HR added it. */
  const methodOf = (f: { scans: Parameters<typeof effectiveEvents>[0]; corrections: Parameters<typeof effectiveEvents>[1] }) => {
    const first = effectiveEvents(f.scans, f.corrections).find((e) => e.kind === 'in');
    if (!first) return null;
    if (first.scanId === null) return RECORDED_BY_HR;
    const label = scanMethods.get(first.scanId) ?? null;
    return label && first.corrected ? `${label} · time corrected` : label;
  };
  const all: RollCallRow[] = people.map((p) => {
    const f = facts.get(p.id)!;
    const [d] = summariseDays([date], f.scans, f.corrections, contextFor(p, policy, holidays, today));
    return {
      employeeId: p.id,
      userId: p.userId,
      name: p.user.name,
      staffId: p.staffId,
      department: p.department?.name ?? null,
      photoUpdatedAt: photoOf(p),
      status: d!.status,
      firstIn: d!.firstIn,
      lastOut: d!.lastOut,
      stillIn: d!.stillIn,
      late: d!.late,
      leftEarly: d!.leftEarly,
      method: methodOf(f),
    };
  });
  const counted = all.filter((r) => r.status !== 'not_employed');
  const counts = {
    total: counted.length,
    in: counted.filter((r) => GROUP.in.includes(r.status)).length,
    late: counted.filter((r) => r.late).length,
    absent: counted.filter((r) => GROUP.absent.includes(r.status)).length,
    leave: counted.filter((r) => GROUP.leave.includes(r.status)).length,
    out: counted.filter((r) => GROUP.out.includes(r.status)).length,
  };
  // Absent first, then late, then the rest (Palm Nova's order, which puts who needs a call on top).
  const order: DayStatus[] = ['absent', 'not_in_yet', 'late', 'half_day', 'present', 'off_site', 'leave_paid', 'leave_unpaid', 'excused', 'holiday', 'rest'];
  const rows = counted
    .filter((r) => !query.status || GROUP[query.status].includes(r.status))
    .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.name.localeCompare(b.name));
  return { date, isToday: date === today, rows, counts, rules: rulesOf(policy) };
}

export type MonthGridRow = {
  employeeId: number;
  name: string;
  staffId: string;
  department: string | null;
  codes: string[];
  late: boolean[];
  leftEarly: boolean[];
  /** "08:05–16:20" per day, or null when there was no check-in. */
  times: (string | null)[];
  totals: MonthTotals;
  corrections: number;
};

export type MonthGrid = { month: string; days: string[]; holidays: Record<string, string>; rows: MonthGridRow[]; rules: RuleNote };

async function monthRows(db: PrismaClient, viewer: Viewer, code: AttendanceCode, month: string, today: string, departmentId?: number) {
  const days = daysOfMonth(month);
  const from = days[0]!;
  const to = days[days.length - 1]!;
  const [people, policy, holidays] = await Promise.all([peopleInScope(db, viewer, code, from, to, departmentId), attendancePolicy(db), holidaysBetween(db, from, to)]);
  const facts = await loadFacts(
    db,
    people.map((p) => p.id),
    from,
    to,
  );
  const rows = people.map((p) => {
    const f = facts.get(p.id)!;
    const summaries = summariseDays(days, f.scans, f.corrections, contextFor(p, policy, holidays, today));
    return { person: p, summaries, corrections: f.corrections.length };
  });
  return { days, rows, policy, holidays };
}

/** The month grid (canvas Attendance → month), worked out from scans, corrections and holidays. */
export async function monthGrid(db: PrismaClient, viewer: Viewer, query: { month?: string; departmentId?: number }, now: Date): Promise<MonthGrid> {
  const today = dayOf(now);
  const month = monthOrNow(query.month, today);
  const { days, rows, policy, holidays } = await monthRows(db, viewer, 'view_attendance_records', month, today, query.departmentId);
  return {
    month,
    days,
    holidays: Object.fromEntries(holidays),
    rows: rows.map(({ person: p, summaries, corrections }) => ({
      employeeId: p.id,
      name: p.user.name,
      staffId: p.staffId,
      department: p.department?.name ?? null,
      codes: summaries.map((d) => DAY_CODES[d.status]),
      late: summaries.map((d) => d.late),
      leftEarly: summaries.map((d) => d.leftEarly),
      times: summaries.map((d) => (d.firstIn ? `${timeOfDay(new Date(d.firstIn))}–${d.lastOut && !d.stillIn ? timeOfDay(new Date(d.lastOut)) : '…'}` : null)),
      totals: monthTotals(summaries),
      corrections,
    })),
    rules: rulesOf(policy),
  };
}

/** The month CSV for payroll, in Palm Nova's column contract. */
export async function monthCsv(db: PrismaClient, viewer: Viewer, month: string | undefined, now: Date): Promise<{ month: string; csv: string }> {
  if (!can(viewer.permissions, 'view_attendance_reports')) throw notFound();
  const today = dayOf(now);
  const m = monthOrNow(month, today);
  const { rows } = await monthRows(db, viewer, 'view_attendance_reports', m, today);
  const lines = [csvLine(MONTH_CSV_HEADER)];
  for (const { person: p, summaries, corrections } of [...rows].sort((a, b) => a.person.staffId.localeCompare(b.person.staffId))) {
    const t = monthTotals(summaries);
    const { surname, firstName } = splitName(p.user.name);
    lines.push(
      csvLine([
        p.staffId,
        surname,
        firstName,
        p.department?.name ?? '',
        t.present,
        t.absent,
        t.late,
        t.leavePaid,
        t.leaveUnpaid,
        t.workedOnLeave,
        (t.minutes / 60).toFixed(2),
        corrections,
      ]),
    );
  }
  return { month: m, csv: `${lines.join('\r\n')}\r\n` };
}

/** The daily register CSV: every person, every day of the month up to today, with sign-in and sign-out times. */
export async function registerCsv(db: PrismaClient, viewer: Viewer, month: string | undefined, now: Date): Promise<{ month: string; csv: string }> {
  if (!can(viewer.permissions, 'view_attendance_reports')) throw notFound();
  const today = dayOf(now);
  const m = monthOrNow(month, today);
  const { rows } = await monthRows(db, viewer, 'view_attendance_reports', m, today);
  const lines = [csvLine(REGISTER_CSV_HEADER)];
  const yesNo = (v: boolean) => (v ? 'yes' : 'no');
  for (const { person: p, summaries } of [...rows].sort((a, b) => a.person.staffId.localeCompare(b.person.staffId))) {
    for (const d of summaries) {
      if (d.status === 'upcoming' || d.status === 'not_employed') continue;
      lines.push(
        csvLine([
          p.staffId,
          p.user.name,
          p.department?.name ?? '',
          d.day,
          d.status,
          d.firstIn ? timeOfDay(new Date(d.firstIn)) : '',
          d.lastOut && !d.stillIn ? timeOfDay(new Date(d.lastOut)) : '',
          (d.minutes / 60).toFixed(2),
          yesNo(d.late),
          yesNo(d.leftEarly),
          yesNo(d.status === 'half_day'),
          d.corrections,
        ]),
      );
    }
  }
  return { month: m, csv: `${lines.join('\r\n')}\r\n` };
}
