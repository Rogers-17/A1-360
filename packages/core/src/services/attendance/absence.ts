import { Prisma, type PrismaClient } from '../../generated/prisma/client';
import { isWorkingDay, summariseDays } from '../../attendance/days';
import { dayOf, minuteOfDay, startOfDay } from '../../attendance/time';
import { audit } from '../../audit';
import { absenceEmailMinutes } from '../../settings/policy';
import { attendancePolicy, contextFor, employedBetween, employeeFactsSelect, holidaysBetween, loadFacts } from './common';

/**
 * The daily absence email (decision B10), run by an hPanel cron job. Off
 * until HR or the CEO sets a time in Settings → Policy. Runs at most once a
 * day; a repeated call finds the day's row and does nothing.
 */

export type AbsenceList = { to: string; name: string; people: { name: string; staffId: string }[] };

export type AbsencePlan =
  | { send: false; reason: 'off' | 'too_early' | 'not_a_working_day' | 'already_sent' | 'nobody_absent' }
  | { send: true; day: string; absent: number; lists: AbsenceList[] };

const JOB = 'attendance-absent';

export async function planAbsenceEmails(db: PrismaClient, now: Date): Promise<AbsencePlan> {
  const today = dayOf(now);
  const setting = await db.policySetting.findUnique({ where: { key: 'attendance_absence_email_at' }, select: { value: true } });
  const at = absenceEmailMinutes(setting?.value);
  if (at === null) return { send: false, reason: 'off' };
  if (minuteOfDay(now) < at) return { send: false, reason: 'too_early' };
  const [policy, holidays] = await Promise.all([attendancePolicy(db), holidaysBetween(db, today, today)]);
  if (!isWorkingDay(today, { restDays: policy.restDays, holidays })) return { send: false, reason: 'not_a_working_day' };

  // Claim the day first, so two cron calls can't both send.
  try {
    await db.cronRun.create({ data: { job: JOB, day: startOfDay(today) } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return { send: false, reason: 'already_sent' };
    throw error;
  }

  const people = await db.employee.findMany({
    where: { AND: [{ isActive: true }, employedBetween(today, today)] },
    select: { ...employeeFactsSelect, supervisor: { select: { user: { select: { name: true, email: true, profile: { select: { isActive: true } } } } } } },
    orderBy: { user: { name: 'asc' } },
  });
  const facts = await loadFacts(
    db,
    people.map((p) => p.id),
    today,
    today,
  );
  const absent = people.filter((p) => {
    const f = facts.get(p.id)!;
    return summariseDays([today], f.scans, f.corrections, contextFor(p, policy, holidays, today))[0]!.status === 'not_in_yet';
  });
  if (absent.length === 0) return { send: false, reason: 'nobody_absent' };

  const lists = new Map<string, AbsenceList>();
  const add = (to: string, name: string, person: { name: string; staffId: string }) => {
    let list = lists.get(to);
    if (!list) lists.set(to, (list = { to, name, people: [] }));
    if (!list.people.some((x) => x.staffId === person.staffId)) list.people.push(person);
  };
  for (const p of absent) {
    const sup = p.supervisor?.user;
    if (sup && sup.profile?.isActive) add(sup.email, sup.name, { name: p.user.name, staffId: p.staffId });
  }
  // HR (and Admin) get the whole list: everyone holding correct_attendance for all staff.
  const hr = await db.user.findMany({
    where: { profile: { isActive: true }, roles: { some: { role: { permissions: { some: { scope: 'all', permission: { code: 'correct_attendance' } } } } } } },
    select: { name: true, email: true },
  });
  for (const u of hr) for (const p of absent) add(u.email, u.name, { name: p.user.name, staffId: p.staffId });
  return { send: true, day: today, absent: absent.length, lists: [...lists.values()] };
}

export async function recordAbsenceEmails(db: PrismaClient, day: string, sent: number, failed: number, absent: number): Promise<void> {
  await audit(db, {
    action: 'attendance.absence_emails_sent',
    targetType: 'cron',
    targetId: `${JOB}:${day}`,
    summary: `Absence emails for ${day}: ${sent} sent${failed ? `, ${failed} failed` : ''} (${absent} people not checked in)`,
  });
}
