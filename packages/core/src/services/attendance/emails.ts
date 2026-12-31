import type { PrismaClient } from '../../generated/prisma/client';
import { EMAIL_DEFAULTS, EMAIL_VARIABLES, renderTemplate, type AttendanceEmailInput, type EmailKind } from '../../attendance/emails';
import { dayOf } from '../../attendance/time';
import { audit } from '../../audit';
import { notFound, type Actor } from '../errors';
import { attendancePolicy } from './common';

/**
 * The attendance emails (P3d Stage 5; card on Check-in codes,
 * manage_attendance_codes). The API sends them after the scan is saved and
 * never waits for them; each send or failure is counted here.
 */

export type EmailMessage = { to: string; subject: string; text: string };

export type AttendanceEmailView = {
  kind: EmailKind;
  enabled: boolean;
  subject: string;
  body: string;
  variables: readonly string[];
  sentCount: number;
  failedCount: number;
  lastFailedAt: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
};

// Monrovia keeps GMT all year, so UTC dates and times read the same there.
const dateFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const timeFmt = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'UTC' });
/** "Monday 14 December 2026", the same on every server (some ICU versions add a comma after the weekday). */
export const emailDate = (at: Date) => {
  const part = (type: Intl.DateTimeFormatPartTypes) => dateFmt.formatToParts(at).find((p) => p.type === type)?.value ?? '';
  return `${part('weekday')} ${part('day')} ${part('month')} ${part('year')}`;
};
export const emailTime = (at: Date) => timeFmt.format(at);

async function template(db: PrismaClient, kind: EmailKind) {
  const row = await db.attendanceEmail.findUnique({ where: { kind }, select: { enabled: true, subject: true, body: true } });
  return row ?? { enabled: false, ...EMAIL_DEFAULTS[kind] };
}

export async function attendanceEmails(db: PrismaClient): Promise<AttendanceEmailView[]> {
  const rows = await db.attendanceEmail.findMany({ include: { updatedBy: { select: { name: true } } } });
  return (['check_in', 'absence'] as const).map((kind) => {
    const r = rows.find((x) => x.kind === kind);
    return {
      kind,
      enabled: r?.enabled ?? false,
      subject: r?.subject ?? EMAIL_DEFAULTS[kind].subject,
      body: r?.body ?? EMAIL_DEFAULTS[kind].body,
      variables: EMAIL_VARIABLES[kind],
      sentCount: r?.sentCount ?? 0,
      failedCount: r?.failedCount ?? 0,
      lastFailedAt: r?.lastFailedAt?.toISOString() ?? null,
      updatedAt: r?.updatedAt.toISOString() ?? null,
      updatedBy: r?.updatedBy?.name ?? null,
    };
  });
}

export async function updateAttendanceEmail(db: PrismaClient, actor: Actor, kind: EmailKind, input: AttendanceEmailInput): Promise<AttendanceEmailView> {
  const before = await template(db, kind);
  // The absence email is switched on and off by its send time, not here.
  const enabled = kind === 'check_in' ? input.enabled : false;
  const data = { enabled, subject: input.subject, body: input.body, updatedById: actor.userId };
  await db.attendanceEmail.upsert({ where: { kind }, create: { kind, ...data }, update: data });
  const changed = (['enabled', 'subject', 'body'] as const).filter((k) => before[k] !== data[k]);
  if (changed.length) {
    await audit(db, {
      actorId: actor.userId,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
      action: 'attendance.email_updated',
      targetType: 'attendance_email',
      targetId: kind,
      summary:
        kind === 'check_in'
          ? `Changed the check-in email${changed.includes('enabled') ? ` (switched ${enabled ? 'on' : 'off'})` : ''}`
          : 'Changed the absence email',
      details: {
        before: Object.fromEntries(changed.map((k) => [k, before[k]])),
        after: Object.fromEntries(changed.map((k) => [k, data[k]])),
      },
    });
  }
  const view = (await attendanceEmails(db)).find((v) => v.kind === kind);
  if (!view) throw notFound();
  return view;
}

/** Counts one send or failure. A missing row is made with the default template. */
export async function recordEmailOutcome(db: PrismaClient, kind: EmailKind, ok: boolean, now: Date, count = 1): Promise<void> {
  if (count <= 0) return;
  const inc = ok ? { sentCount: { increment: count } } : { failedCount: { increment: count }, lastFailedAt: now };
  await db.attendanceEmail.upsert({
    where: { kind },
    create: { kind, ...EMAIL_DEFAULTS[kind], ...(ok ? { sentCount: count } : { failedCount: count, lastFailedAt: now }) },
    update: inc,
  });
}

const checkInStatus = (late: boolean, judged: boolean) => (!judged ? 'Signed in' : late ? 'Late' : 'On time');

/** The check-in email for an accepted "in" scan, or null when it is switched off or there is no address. */
export async function checkInEmail(db: PrismaClient, scanId: number, late: boolean): Promise<EmailMessage | null> {
  const t = await template(db, 'check_in');
  if (!t.enabled) return null;
  const scan = await db.attendanceScan.findUnique({
    where: { id: scanId },
    select: { result: true, kind: true, at: true, employee: { select: { staffId: true, user: { select: { name: true, email: true } } } } },
  });
  if (!scan || scan.result !== 'accepted' || scan.kind !== 'in' || !scan.employee.user.email) return null;
  const person = scan.employee;
  const policy = await attendancePolicy(db);
  const at = scan.at;
  const values = { name: person.user.name, staff_id: person.staffId, date: emailDate(at), time: emailTime(at), status: checkInStatus(late, policy.lateness.judged) };
  return { to: person.user.email, subject: renderTemplate('check_in', t.subject, values), text: renderTemplate('check_in', t.body, values) };
}

export type AbsenceTemplate = { subject: string; body: string };

export const absenceTemplate = async (db: PrismaClient): Promise<AbsenceTemplate> => {
  const t = await template(db, 'absence');
  return { subject: t.subject, body: t.body };
};

/** One absence list email: the template, then the list and the link, which are always added. */
export function absenceMessage(
  t: AbsenceTemplate,
  list: { to: string; name: string; people: { name: string; staffId: string }[] },
  day: string,
  appUrl: string,
): EmailMessage {
  const values = { name: list.name, date: emailDate(new Date(`${day}T12:00:00Z`)) };
  return {
    to: list.to,
    subject: renderTemplate('absence', t.subject, values),
    text: [
      renderTemplate('absence', t.body, values),
      '',
      ...list.people.map((p) => `- ${p.name} (${p.staffId})`),
      '',
      'If someone is on leave, working off-site or forgot to scan, record it as a correction:',
      `${appUrl.replace(/\/+$/, '')}/hr/attendance`,
    ].join('\n'),
  };
}

/** "Send a test to me": the draft as typed, filled in with the sender's own details. */
export async function testEmail(db: PrismaClient, actor: Actor, kind: EmailKind, draft: { subject: string; body: string }, appUrl: string, now: Date): Promise<EmailMessage> {
  const me = await db.user.findUnique({ where: { id: actor.userId }, select: { name: true, email: true, employee: { select: { staffId: true } } } });
  if (!me) throw notFound();
  const tag = (m: EmailMessage): EmailMessage => ({ ...m, subject: `[Test] ${m.subject}` });
  if (kind === 'check_in') {
    const values = { name: me.name, staff_id: me.employee?.staffId ?? '[Staff ID]', date: emailDate(now), time: emailTime(now), status: 'On time' };
    return tag({ to: me.email, subject: renderTemplate('check_in', draft.subject, values), text: renderTemplate('check_in', draft.body, values) });
  }
  return tag(absenceMessage(draft, { to: me.email, name: me.name, people: [{ name: '[Technician 3]', staffId: 'A1-000' }] }, dayOf(now), appUrl));
}
