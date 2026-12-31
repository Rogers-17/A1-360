import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import type { PermissionMap } from '../../auth/permissions';
import { dayOf, atTime, nextDay, startOfDay, timeOfDay } from '../../attendance/time';
import { CORRECTION_REASONS, CORRECTION_TYPE_LABELS } from '../../attendance/labels';
import type { CorrectionInput, DayCorrectionInput } from '../../attendance/schemas';
import { audit } from '../../audit';
import { conflict, invalid, notFound, RuleError, type Actor } from '../errors';
import { attendanceScope } from './common';

/**
 * Corrections (decision B9): they sit beside the scans and never change
 * them. The person asks; someone holding correct_attendance for them
 * approves or rejects; or that person corrects directly, with a reason.
 * Nobody corrects or approves their own attendance. Palm Nova had no
 * requests, no way to add a missing scan, allowed self-correction, and let
 * a later edit "un-void" a scan.
 */

export type CorrectionView = {
  id: number;
  employee: { id: number; name: string; staffId: string };
  day: string;
  type: CorrectionInput['type'];
  typeLabel: string;
  scan: { id: number; kind: 'in' | 'out' | null; at: string } | null;
  newTime: string | null;
  reasonCode: string;
  reasonLabel: string;
  note: string;
  status: 'requested' | 'approved' | 'rejected';
  requestedBy: string | null;
  decidedBy: string | null;
  decidedAt: string | null;
  rejectReason: string | null;
  createdAt: string;
};

type CorrectionActor = Actor & { permissions: PermissionMap };

const correctionSelect = {
  id: true,
  day: true,
  type: true,
  newTime: true,
  reasonCode: true,
  note: true,
  status: true,
  decidedAt: true,
  rejectReason: true,
  createdAt: true,
  employee: { select: { id: true, staffId: true, user: { select: { name: true } } } },
  scan: { select: { id: true, kind: true, at: true } },
  requestedBy: { select: { name: true } },
  decidedBy: { select: { name: true } },
} satisfies Prisma.AttendanceCorrectionSelect;

const toView = (c: Prisma.AttendanceCorrectionGetPayload<{ select: typeof correctionSelect }>): CorrectionView => ({
  id: c.id,
  employee: { id: c.employee.id, name: c.employee.user.name, staffId: c.employee.staffId },
  day: dayOf(c.day),
  type: c.type,
  typeLabel: CORRECTION_TYPE_LABELS[c.type],
  scan: c.scan ? { id: c.scan.id, kind: c.scan.kind, at: c.scan.at.toISOString() } : null,
  newTime: c.newTime?.toISOString() ?? null,
  reasonCode: c.reasonCode,
  reasonLabel: CORRECTION_REASONS[c.reasonCode as keyof typeof CORRECTION_REASONS] ?? c.reasonCode,
  note: c.note,
  status: c.status,
  requestedBy: c.requestedBy?.name ?? null,
  decidedBy: c.decidedBy?.name ?? null,
  decidedAt: c.decidedAt?.toISOString() ?? null,
  rejectReason: c.rejectReason,
  createdAt: c.createdAt.toISOString(),
});

type Employee = { id: number; userId: string; name: string; employedFrom: string };

async function employeeById(db: PrismaClient, id: number): Promise<Employee | null> {
  const e = await db.employee.findUnique({ where: { id }, select: { id: true, userId: true, startDate: true, createdAt: true, user: { select: { name: true } } } });
  return e ? { id: e.id, userId: e.userId, name: e.user.name, employedFrom: dayOf(e.startDate ?? e.createdAt) } : null;
}

/** The person, if this actor may correct their attendance; 404 otherwise; 403 for their own. */
async function correctable(db: PrismaClient, actor: CorrectionActor, employeeId: number): Promise<Employee> {
  const scope = attendanceScope(actor.permissions, actor.userId, 'correct_attendance');
  const found = scope ? await db.employee.findFirst({ where: { AND: [{ id: employeeId }, scope] }, select: { id: true } }) : null;
  const e = found ? await employeeById(db, employeeId) : null;
  if (!e) throw notFound('That person is not in your team (or not on the register).');
  if (e.userId === actor.userId) throw new RuleError(403, 'own_attendance', 'You can’t correct your own attendance. Ask your supervisor or HR.');
  return e;
}

/**
 * Checks a correction against the record as it stands. Run when it is asked
 * for and again when it is approved, because the record may have changed.
 */
async function checkCorrection(db: PrismaClient, e: Employee, input: CorrectionInput, now: Date): Promise<{ newTime: Date | null; scanId: number | null }> {
  const today = dayOf(now);
  if (input.day > today) throw invalid({ day: 'That day hasn’t happened yet.' });
  if (input.day < e.employedFrom) throw invalid({ day: `${e.name} started on ${e.employedFrom}.` });
  const newTime = input.time ? atTime(input.day, input.time) : null;
  if (newTime && newTime > now) throw invalid({ time: 'That time hasn’t happened yet.' });

  let scanId: number | null = null;
  if (input.type === 'change_time' || input.type === 'void_scan') {
    const scan = await db.attendanceScan.findUnique({ where: { id: input.scanId! }, select: { id: true, employeeId: true, result: true, at: true } });
    if (!scan || scan.employeeId !== e.id || scan.result !== 'accepted') throw invalid({ scanId: 'Choose one of the scans on that day.' });
    if (dayOf(scan.at) !== input.day) throw invalid({ scanId: 'That scan is on another day.' });
    const voided = await db.attendanceCorrection.findFirst({ where: { scanId: scan.id, type: 'void_scan', status: 'approved' }, select: { id: true } });
    if (voided) throw conflict('That scan has already been removed, so it can’t be changed.');
    scanId = scan.id;
  }
  return { newTime, scanId };
}

/** Checks each correction, writes them all or none, then audits each. */
async function createMany(
  db: PrismaClient,
  actor: Actor,
  e: Employee,
  inputs: CorrectionInput[],
  now: Date,
  status: 'requested' | 'approved',
): Promise<CorrectionView[]> {
  const checked: { input: CorrectionInput; newTime: Date | null; scanId: number | null }[] = [];
  for (const input of inputs) checked.push({ input, ...(await checkCorrection(db, e, input, now)) });
  const rows = await db.$transaction(async (tx) => {
    const out = [];
    for (const { input, newTime, scanId } of checked) {
      out.push(
        await tx.attendanceCorrection.create({
          data: {
            employeeId: e.id,
            day: startOfDay(input.day),
            type: input.type,
            scanId,
            newTime,
            reasonCode: input.reasonCode,
            note: input.note,
            status,
            requestedById: actor.userId,
            ...(status === 'approved' ? { decidedById: actor.userId, decidedAt: now } : {}),
          },
          select: correctionSelect,
        }),
      );
    }
    return out;
  });
  for (const [i, row] of rows.entries()) {
    const { input, newTime } = checked[i]!;
    const what = `${CORRECTION_TYPE_LABELS[input.type]} on ${input.day}${newTime ? ` at ${timeOfDay(newTime)}` : ''}`;
    await audit(db, {
      actorId: actor.userId,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
      action: status === 'approved' ? 'attendance.correction_made' : 'attendance.correction_requested',
      targetType: 'employee',
      targetId: String(e.id),
      summary: status === 'approved' ? `Corrected the attendance of ${e.name}: ${what}` : `Asked for an attendance correction: ${what}`,
      details: { after: { correction: row.id, type: input.type, day: input.day, time: input.time || null }, reason: CORRECTION_REASONS[input.reasonCode] + (input.note ? `: ${input.note}` : '') },
    });
  }
  return rows.map(toView);
}

const create = async (db: PrismaClient, actor: Actor, e: Employee, input: CorrectionInput, now: Date, status: 'requested' | 'approved') =>
  (await createMany(db, actor, e, [input], now, status))[0]!;

async function ownEmployee(db: PrismaClient, actor: Actor): Promise<Employee> {
  const own = await db.employee.findUnique({ where: { userId: actor.userId }, select: { id: true } });
  const e = own ? await employeeById(db, own.id) : null;
  if (!e) throw new RuleError(409, 'not_on_register', 'You are not on the staff register.');
  return e;
}

/** Reasons that stand for the whole day when no time is given. */
const DAY_MARK_REASONS: Partial<Record<CorrectionInput['reasonCode'], CorrectionInput['type']>> = { off_site: 'off_site', half_day_agreed: 'half_day' };

/**
 * My attendance → "Ask for a correction" (canvas dialog): the correct
 * clock-in moves that day's first check-in, or adds one when there is none;
 * the correct clock-out does the same with the last check-out. With no time,
 * "Working off-site" and "Half day agreed" mark the day. All or nothing.
 */
export async function requestDayCorrection(db: PrismaClient, actor: Actor, input: DayCorrectionInput, now: Date): Promise<CorrectionView[]> {
  const e = await ownEmployee(db, actor);
  const scans = await db.attendanceScan.findMany({
    where: { employeeId: e.id, result: 'accepted', at: { gte: startOfDay(input.day), lt: startOfDay(nextDay(input.day)) }, corrections: { none: { type: 'void_scan', status: 'approved' } } },
    orderBy: { at: 'asc' },
    select: { id: true, kind: true },
  });
  const base = { day: input.day, reasonCode: input.reasonCode, note: input.note };
  const inputs: CorrectionInput[] = [];
  if (input.in) {
    const first = scans.find((s) => s.kind === 'in');
    inputs.push(first ? { ...base, type: 'change_time', scanId: first.id, time: input.in } : { ...base, type: 'add_in', scanId: null, time: input.in });
  }
  if (input.out) {
    const last = [...scans].reverse().find((s) => s.kind === 'out');
    inputs.push(last ? { ...base, type: 'change_time', scanId: last.id, time: input.out } : { ...base, type: 'add_out', scanId: null, time: input.out });
  }
  if (inputs.length === 0) {
    const mark = DAY_MARK_REASONS[input.reasonCode];
    if (!mark) throw invalid({ in: 'Give the correct clock-in or clock-out time.' });
    inputs.push({ ...base, type: mark, scanId: null, time: '' });
  }
  return createMany(db, actor, e, inputs, now, 'requested');
}

/** My attendance → "Ask for a correction". */
export async function requestCorrection(db: PrismaClient, actor: Actor, input: CorrectionInput, now: Date): Promise<CorrectionView> {
  return create(db, actor, await ownEmployee(db, actor), input, now, 'requested');
}

/** A supervisor or HR corrects someone's attendance directly. */
export async function makeCorrection(db: PrismaClient, actor: CorrectionActor, employeeId: number, input: CorrectionInput, now: Date): Promise<CorrectionView> {
  const e = await correctable(db, actor, employeeId);
  return create(db, actor, e, input, now, 'approved');
}

async function pendingFor(db: PrismaClient, actor: CorrectionActor, id: number) {
  const c = await db.attendanceCorrection.findUnique({ where: { id }, select: { ...correctionSelect, scanId: true } });
  if (!c) throw notFound('No such correction.');
  const e = await correctable(db, actor, c.employee.id);
  if (c.status !== 'requested') throw conflict(`This correction was already ${c.status}.`);
  return { c, e };
}

export async function approveCorrection(db: PrismaClient, actor: CorrectionActor, id: number, now: Date): Promise<CorrectionView> {
  const { c, e } = await pendingFor(db, actor, id);
  await checkCorrection(
    db,
    e,
    {
      day: dayOf(c.day),
      type: c.type,
      scanId: c.scanId,
      time: c.newTime ? timeOfDay(c.newTime) : '',
      reasonCode: c.reasonCode as CorrectionInput['reasonCode'],
      note: c.note,
    },
    now,
  );
  // Only a still-pending request is decided, even if two people click at once.
  const changed = await db.attendanceCorrection.updateMany({ where: { id, status: 'requested' }, data: { status: 'approved', decidedById: actor.userId, decidedAt: now } });
  if (changed.count === 0) throw conflict('Someone else has just decided this correction.');
  await audit(db, {
    actorId: actor.userId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    action: 'attendance.correction_approved',
    targetType: 'employee',
    targetId: String(e.id),
    summary: `Approved ${e.name}’s correction: ${CORRECTION_TYPE_LABELS[c.type]} on ${dayOf(c.day)}`,
    details: { after: { correction: id } },
  });
  return toView(await db.attendanceCorrection.findUniqueOrThrow({ where: { id }, select: correctionSelect }));
}

export async function rejectCorrection(db: PrismaClient, actor: CorrectionActor, id: number, reason: string, now: Date): Promise<CorrectionView> {
  const { c, e } = await pendingFor(db, actor, id);
  const changed = await db.attendanceCorrection.updateMany({
    where: { id, status: 'requested' },
    data: { status: 'rejected', decidedById: actor.userId, decidedAt: now, rejectReason: reason },
  });
  if (changed.count === 0) throw conflict('Someone else has just decided this correction.');
  await audit(db, {
    actorId: actor.userId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    action: 'attendance.correction_rejected',
    targetType: 'employee',
    targetId: String(e.id),
    summary: `Rejected ${e.name}’s correction: ${CORRECTION_TYPE_LABELS[c.type]} on ${dayOf(c.day)}`,
    details: { after: { correction: id }, reason },
  });
  return toView(await db.attendanceCorrection.findUniqueOrThrow({ where: { id }, select: correctionSelect }));
}

/** The corrections queue: the people this actor may correct, never their own. */
export async function listCorrections(db: PrismaClient, actor: CorrectionActor, status: 'requested' | 'approved' | 'rejected'): Promise<CorrectionView[]> {
  const scope = attendanceScope(actor.permissions, actor.userId, 'correct_attendance');
  if (!scope) return [];
  const rows = await db.attendanceCorrection.findMany({
    where: { status, employee: { AND: [scope, { userId: { not: actor.userId } }] } },
    orderBy: status === 'requested' ? { createdAt: 'asc' } : { decidedAt: 'desc' },
    take: 200,
    select: correctionSelect,
  });
  return rows.map(toView);
}

/** One person's corrections (their own page, or their record). */
export async function correctionsOf(db: PrismaClient, employeeId: number, from: string, to: string): Promise<CorrectionView[]> {
  const rows = await db.attendanceCorrection.findMany({
    where: { employeeId, day: { gte: startOfDay(from), lte: startOfDay(to) } },
    orderBy: { createdAt: 'desc' },
    select: correctionSelect,
  });
  return rows.map(toView);
}
