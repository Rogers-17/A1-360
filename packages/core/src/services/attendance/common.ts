import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import { employeeTeamFilter, scopeWhere } from '../../auth/scope';
import type { PermissionMap } from '../../auth/permissions';
import { type CorrectionFact, type DayContext, type ScanFact } from '../../attendance/days';
import { dayOf, nextDay, startOfDay } from '../../attendance/time';
import { halfDayMinutes, latenessPolicy, policySwitch, readPolicy, restDays, workdayEndMinutes, type LatenessPolicy } from '../../settings/policy';

export type AttendanceCode = 'view_attendance_records' | 'correct_attendance' | 'view_attendance_reports';

export type AttendancePolicy = {
  lateness: LatenessPolicy;
  /** The late rule is still the seeded draft (needs the CEO's written OK). */
  latenessDraft: boolean;
  restDays: number[] | null;
  restDaysDraft: boolean;
  onePhone: boolean;
  absenceEmailAt: string | null;
  workdayEndMinutes: number | null;
  halfDayMinutes: number | null;
  /** Either day rule is still the seeded draft. */
  dayRulesDraft: boolean;
};

export async function attendancePolicy(db: PrismaClient): Promise<AttendancePolicy> {
  const rows = new Map(
    (
      await db.policySetting.findMany({
        where: {
          key: {
            in: [
              'attendance_workday_start',
              'attendance_late_after_minutes',
              'leave_rest_days',
              'attendance_one_phone',
              'attendance_absence_email_at',
              'attendance_workday_end',
              'attendance_half_day_hours',
            ],
          },
        },
        select: { key: true, value: true, isDraft: true },
      })
    ).map((r) => [r.key, r]),
  );
  const absence = readPolicy('attendance_absence_email_at', rows.get('attendance_absence_email_at')?.value);
  return {
    lateness: latenessPolicy(rows.get('attendance_workday_start')?.value, rows.get('attendance_late_after_minutes')?.value),
    latenessDraft: Boolean(rows.get('attendance_workday_start')?.isDraft || rows.get('attendance_late_after_minutes')?.isDraft),
    restDays: restDays(rows.get('leave_rest_days')?.value),
    restDaysDraft: Boolean(rows.get('leave_rest_days')?.isDraft),
    onePhone: policySwitch('attendance_one_phone', rows.get('attendance_one_phone')?.value),
    absenceEmailAt: absence.ok && absence.value !== 'off' ? absence.value : null,
    workdayEndMinutes: workdayEndMinutes(rows.get('attendance_workday_end')?.value),
    halfDayMinutes: halfDayMinutes(rows.get('attendance_half_day_hours')?.value),
    dayRulesDraft: Boolean(rows.get('attendance_workday_end')?.isDraft || rows.get('attendance_half_day_hours')?.isDraft),
  };
}

/** Holidays from `from` to `to`, both included. */
export async function holidaysBetween(db: PrismaClient, from: string, to: string): Promise<Map<string, string>> {
  const rows = await db.attendanceHoliday.findMany({ where: { day: { gte: startOfDay(from), lte: startOfDay(to) } }, select: { day: true, name: true } });
  return new Map(rows.map((r) => [dayOf(r.day), r.name]));
}

/** The employees this actor reaches with `code`; null when none. */
export function attendanceScope(permissions: PermissionMap, userId: string, code: AttendanceCode) {
  return scopeWhere<Prisma.EmployeeWhereInput>(permissions, code, { team: employeeTeamFilter(userId) });
}

/** On the register at some point between `from` and `to` (former staff stay in the months they worked). */
export function employedBetween(from: string, to: string): Prisma.EmployeeWhereInput {
  return {
    AND: [
      { OR: [{ startDate: { lte: startOfDay(to) } }, { startDate: null, createdAt: { lt: startOfDay(nextDay(to)) } }] },
      { OR: [{ endedAt: null }, { endedAt: { gte: startOfDay(from) } }] },
    ],
  };
}

export const employeeFactsSelect = {
  id: true,
  userId: true,
  staffId: true,
  startDate: true,
  createdAt: true,
  endedAt: true,
  user: { select: { name: true, personalProfile: { select: { photoKey: true, photoUpdatedAt: true } } } },
  department: { select: { id: true, name: true } },
  supervisorId: true,
} satisfies Prisma.EmployeeSelect;

export type EmployeeFacts = Prisma.EmployeeGetPayload<{ select: typeof employeeFactsSelect }>;

export const photoOf = (e: EmployeeFacts) =>
  e.user.personalProfile?.photoKey && e.user.personalProfile.photoUpdatedAt ? e.user.personalProfile.photoUpdatedAt.toISOString() : null;

/** The day context for one person. With no start date, the day the record was made. */
export function contextFor(e: Pick<EmployeeFacts, 'startDate' | 'createdAt' | 'endedAt'>, policy: AttendancePolicy, holidays: ReadonlyMap<string, string>, today: string): DayContext {
  return {
    today,
    restDays: policy.restDays,
    holidays,
    lateness: policy.lateness,
    workdayEndMinutes: policy.workdayEndMinutes,
    halfDayMinutes: policy.halfDayMinutes,
    employedFrom: dayOf(e.startDate ?? e.createdAt),
    employedUntil: e.endedAt ? dayOf(e.endedAt) : null,
  };
}

/** Accepted scans and approved corrections for these people, from `from` to `to` (days, both included). */
export async function loadFacts(
  db: PrismaClient | Prisma.TransactionClient,
  employeeIds: number[],
  from: string,
  to: string,
): Promise<Map<number, { scans: ScanFact[]; corrections: CorrectionFact[] }>> {
  const out = new Map<number, { scans: ScanFact[]; corrections: CorrectionFact[] }>();
  for (const id of employeeIds) out.set(id, { scans: [], corrections: [] });
  if (employeeIds.length === 0) return out;
  const [scans, corrections] = await Promise.all([
    db.attendanceScan.findMany({
      where: { employeeId: { in: employeeIds }, result: 'accepted', at: { gte: startOfDay(from), lt: startOfDay(nextDay(to)) } },
      select: { id: true, employeeId: true, kind: true, at: true },
      orderBy: { at: 'asc' },
    }),
    db.attendanceCorrection.findMany({
      where: { employeeId: { in: employeeIds }, status: 'approved', day: { gte: startOfDay(from), lte: startOfDay(to) } },
      select: { id: true, employeeId: true, type: true, day: true, scanId: true, newTime: true, decidedAt: true, replacesId: true },
    }),
  ]);
  for (const s of scans) if (s.kind) out.get(s.employeeId)!.scans.push({ id: s.id, kind: s.kind, at: s.at });
  for (const c of corrections) {
    out.get(c.employeeId)!.corrections.push({ id: c.id, type: c.type, day: dayOf(c.day), scanId: c.scanId, newTime: c.newTime, decidedAt: c.decidedAt ?? new Date(0), replacesId: c.replacesId });
  }
  return out;
}

export const METHOD_LABELS = { door_screen: 'Door screen', printed_code: 'Printed code', staff_card: 'Staff card' } as const;
