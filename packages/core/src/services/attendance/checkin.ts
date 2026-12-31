import { randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '../../generated/prisma/client';
import { effectiveEvents, isCheckedIn, isLate, isWorkingDay } from '../../attendance/days';
import { dayOf, nextDay, startOfDay, timeOfDay } from '../../attendance/time';
import { checkDoorCode, checkStaffMac, hashSecret, parseCode } from '../../attendance/tokens';
import { audit } from '../../audit';
import { notFound, RuleError, type Actor } from '../errors';
import { attendancePolicy, holidaysBetween, loadFacts, METHOD_LABELS } from './common';

/**
 * Checking in and out (canvas MobileCheckIn). The server decides "in" or
 * "out" from what is open today, and uses its own clock. Every attempt is
 * kept, refused ones with their reason (the scans log on Check-in codes).
 */

export type RefusalCode = 'code_unknown' | 'code_expired' | 'code_stopped' | 'screen_unpaired' | 'device_tied' | 'device_shared' | 'too_soon';
/** Refusals that only a staff card at a door tablet can get. */
export type CardRefusalCode = 'card_old' | 'card_inactive';

/** Two scans this close together are a double scan, not a check-out. */
export const MIN_GAP_MS = 2 * 60_000;

export type CheckInResult = {
  scanId: number;
  kind: 'in' | 'out';
  at: string;
  late: boolean;
  method: 'door_screen' | 'printed_code';
  methodLabel: string;
  place: string;
  /** Repeated request: this is the first answer again. */
  repeated: boolean;
};

const REFUSALS: Record<RefusalCode, string> = {
  code_unknown: 'That code didn’t work. Scan the code on the door screen again.',
  code_expired: 'That code has already changed. Door codes change every few seconds, so scan the screen again.',
  code_stopped: 'This printed code has been stopped. Use the door screen, or the newest printed code.',
  screen_unpaired: 'This door screen is not set up any more. Tell HR, and use the printed code meanwhile.',
  device_tied: 'This account is tied to another phone. If you have changed phone, ask HR to move it.',
  device_shared: 'This phone was already used to check someone else in today. Use your own phone, or ask your supervisor to record it.',
  too_soon: 'You scanned a moment ago.',
};

export class CheckInRefused extends RuleError {
  constructor(
    readonly reason: RefusalCode,
    message = REFUSALS[reason],
  ) {
    super(409, reason, message);
  }
}

type Resolved =
  | { ok: true; method: 'door_screen'; doorScreenId: number; place: string }
  | { ok: true; method: 'printed_code'; printedCodeId: number; place: string }
  | { ok: false; reason: RefusalCode; message?: string; doorScreenId?: number; printedCodeId?: number };

async function resolveCode(db: PrismaClient, raw: string, secret: string, now: Date, today: string): Promise<Resolved> {
  const code = parseCode(raw);
  if (code.kind === 'door') {
    const screen = await db.doorScreen.findUnique({ where: { id: code.screenId }, select: { id: true, place: true, isActive: true, cookieHash: true, rotationSeconds: true } });
    if (!screen) return { ok: false, reason: 'code_unknown' };
    const check = checkDoorCode(secret, code, screen.rotationSeconds, now);
    if (check === 'forged') return { ok: false, reason: 'code_unknown' };
    if (!screen.isActive || !screen.cookieHash) return { ok: false, reason: 'screen_unpaired', doorScreenId: screen.id };
    if (check === 'expired') return { ok: false, reason: 'code_expired', doorScreenId: screen.id };
    return { ok: true, method: 'door_screen', doorScreenId: screen.id, place: screen.place };
  }
  if (code.kind === 'printed') {
    const printed = await db.printedCode.findUnique({ where: { token: code.token }, select: { id: true, place: true, validUntil: true, stoppedAt: true } });
    if (!printed) return { ok: false, reason: 'code_unknown' };
    // Stopped beats expired (Palm Nova's revoked-beats-expired).
    if (printed.stoppedAt) return { ok: false, reason: 'code_stopped', printedCodeId: printed.id };
    if (dayOf(printed.validUntil) < today) {
      return {
        ok: false,
        reason: 'code_expired',
        printedCodeId: printed.id,
        message: `This printed code stopped working after ${dayOf(printed.validUntil)}. Use the door screen, or ask HR for the new one.`,
      };
    }
    return { ok: true, method: 'printed_code', printedCodeId: printed.id, place: printed.place };
  }
  return { ok: false, reason: 'code_unknown' };
}

export type CheckInInput = { code: string; requestId: string };
export type CheckInDevice = { hash: string; userAgent: string | null };

/** Checks the signed-in person in or out. Throws CheckInRefused (409) with a plain reason. */
export async function checkIn(
  db: PrismaClient,
  actor: Actor,
  input: CheckInInput,
  device: CheckInDevice,
  options: { now: Date; secret: string },
): Promise<CheckInResult> {
  const { now } = options;
  const today = dayOf(now);
  const employee = await db.employee.findUnique({ where: { userId: actor.userId }, select: { id: true, isActive: true } });
  if (!employee || !employee.isActive) {
    throw new RuleError(409, 'not_on_register', 'You are not on the staff register, so there is nothing to check in to. Ask HR.');
  }

  const repeat = await findRepeat(db, employee.id, input.requestId);
  if (repeat) return repeat;

  const resolved = await resolveCode(db, input.code, options.secret, now, today);
  const policy = await attendancePolicy(db);
  const holidays = await holidaysBetween(db, today, today);
  const userAgent = device.userAgent ? device.userAgent.slice(0, 200) : null;

  type Outcome = { scanId: number; kind: 'in' | 'out' } | { refused: RefusalCode; message?: string };
  let outcome: Outcome;
  try {
    outcome = await db.$transaction(async (tx) => {
      // One check-in at a time per person: concurrent requests wait here.
      await tx.$queryRaw`SELECT id FROM employee WHERE id = ${employee.id} FOR UPDATE`;
      const base = { employeeId: employee.id, at: now, deviceHash: device.hash, userAgent, requestId: input.requestId };
      const refuse = async (reason: RefusalCode, message?: string, links: { doorScreenId?: number; printedCodeId?: number } = {}) => {
        const method = links.doorScreenId ? 'door_screen' : links.printedCodeId ? 'printed_code' : null;
        await tx.attendanceScan.create({ data: { ...base, ...links, method, result: 'refused', refusedReason: reason } });
        return { refused: reason, message } as const;
      };

      if (!resolved.ok) return refuse(resolved.reason, resolved.message, { doorScreenId: resolved.doorScreenId, printedCodeId: resolved.printedCodeId });
      const links = resolved.method === 'door_screen' ? { doorScreenId: resolved.doorScreenId } : { printedCodeId: resolved.printedCodeId };

      // One phone, one person a day: always on.
      const shared = await tx.attendanceScan.findFirst({
        where: { deviceHash: device.hash, result: 'accepted', employeeId: { not: employee.id }, at: { gte: startOfDay(today), lt: startOfDay(nextDay(today)) } },
        select: { id: true },
      });
      if (shared) return refuse('device_shared', undefined, links);

      // Tie each account to one phone: only while the CEO's switch is on.
      if (policy.onePhone) {
        const tie = await tx.attendanceDevice.findUnique({ where: { userId: actor.userId } });
        if (!tie) await tx.attendanceDevice.create({ data: { userId: actor.userId, deviceHash: device.hash, tiedAt: now } });
        else if (tie.deviceHash !== device.hash) return refuse('device_tied', undefined, links);
      }

      const facts = (await loadFacts(tx, [employee.id], today, today)).get(employee.id)!;
      const events = effectiveEvents(facts.scans, facts.corrections);
      const last = facts.scans[facts.scans.length - 1];
      if (last && now.getTime() - last.at.getTime() < MIN_GAP_MS) {
        const again = timeOfDay(new Date(last.at.getTime() + MIN_GAP_MS));
        return refuse(
          'too_soon',
          last.kind === 'in'
            ? `You checked in at ${timeOfDay(last.at)}. To check out, scan again after ${again}.`
            : `You checked out at ${timeOfDay(last.at)}. To check in again, scan after ${again}.`,
          links,
        );
      }
      const kind = isCheckedIn(events) ? 'out' : 'in';
      const scan = await tx.attendanceScan.create({ data: { ...base, ...links, method: resolved.method, result: 'accepted', kind }, select: { id: true } });
      return { scanId: scan.id, kind };
    });
  } catch (error) {
    // The same request id raced itself: answer with whatever was recorded first.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      const again = await findRepeat(db, employee.id, input.requestId);
      if (again) return again;
    }
    throw error;
  }

  if ('refused' in outcome) throw new CheckInRefused(outcome.refused, outcome.message);
  const place = resolved.ok ? resolved.place : '';
  const method = resolved.ok ? resolved.method : 'door_screen';
  let late = false;
  if (outcome.kind === 'in') {
    const facts = (await loadFacts(db, [employee.id], today, today)).get(employee.id)!;
    const firstIn = effectiveEvents(facts.scans, facts.corrections).find((e) => e.kind === 'in');
    late = firstIn?.scanId === outcome.scanId && isWorkingDay(today, { restDays: policy.restDays, holidays }) && isLate(now, policy.lateness);
  }
  return { scanId: outcome.scanId, kind: outcome.kind, at: now.toISOString(), late, method, methodLabel: METHOD_LABELS[method], place, repeated: false };
}

async function findRepeat(db: PrismaClient, employeeId: number, requestId: string): Promise<CheckInResult | null> {
  const s = await db.attendanceScan.findUnique({
    where: { employeeId_requestId: { employeeId, requestId } },
    select: {
      id: true,
      result: true,
      refusedReason: true,
      kind: true,
      at: true,
      method: true,
      doorScreen: { select: { place: true } },
      printedCode: { select: { place: true } },
    },
  });
  if (!s) return null;
  // Phone requests are never staff-card scans, so the card-only reasons and method can't appear here.
  if (s.result === 'refused') throw new CheckInRefused(s.refusedReason && s.refusedReason !== 'card_old' && s.refusedReason !== 'card_inactive' ? s.refusedReason : 'code_unknown');
  const method = s.method === 'printed_code' ? 'printed_code' : 'door_screen';
  return {
    scanId: s.id,
    kind: s.kind ?? 'in',
    at: s.at.toISOString(),
    late: false,
    method,
    methodLabel: METHOD_LABELS[method],
    place: s.doorScreen?.place ?? s.printedCode?.place ?? '',
    repeated: true,
  };
}

/** The optional late reason, added by the person within 15 minutes of checking in. */
export async function setLateReason(db: PrismaClient, actor: Actor, scanId: number, reason: string, now: Date): Promise<void> {
  const scan = await db.attendanceScan.findUnique({ where: { id: scanId }, select: { id: true, at: true, kind: true, result: true, employee: { select: { userId: true } } } });
  if (!scan || scan.employee.userId !== actor.userId || scan.result !== 'accepted' || scan.kind !== 'in') throw notFound('No such check-in.');
  if (now.getTime() - scan.at.getTime() > 15 * 60_000) {
    throw new RuleError(409, 'too_late', 'A reason can be added within 15 minutes of checking in. Ask your supervisor to note it instead.');
  }
  await db.attendanceScan.update({ where: { id: scanId }, data: { lateReason: reason || null } });
}

/** "Ask HR to move it": a phone change request for the device this request came from. */
export async function requestPhoneMove(db: PrismaClient, actor: Actor, deviceHash: string): Promise<{ status: 'pending' | 'already_tied' }> {
  const tie = await db.attendanceDevice.findUnique({ where: { userId: actor.userId } });
  if (!tie || tie.deviceHash === deviceHash) return { status: 'already_tied' };
  const pending = await db.phoneChangeRequest.findFirst({ where: { userId: actor.userId, status: 'pending' }, select: { id: true } });
  if (pending) await db.phoneChangeRequest.update({ where: { id: pending.id }, data: { deviceHash } });
  else await db.phoneChangeRequest.create({ data: { userId: actor.userId, deviceHash } });
  await audit(db, {
    actorId: actor.userId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    action: 'attendance.phone_move_requested',
    targetType: 'user',
    targetId: actor.userId,
    summary: 'Asked HR to move their check-in phone',
  });
  return { status: 'pending' };
}

// Staff cards at a door tablet (P3d Stage 5, SmartSchool's flow) --------------

/** A second scan of the same card this soon is the same scan, not a sign-out. */
export const CARD_REPEAT_MS = 60_000;

export type CardPerson = {
  userId: string;
  name: string;
  staffId: string;
  jobTitle: string | null;
  department: string | null;
  gender: 'male' | 'female' | null;
};

export type CardScanResult =
  | { result: 'in' | 'out'; at: string; late: boolean; judged: boolean; scanId: number; employeeId: number; person: CardPerson }
  /** The card was scanned again within a minute: nothing new is recorded. */
  | { result: 'repeat'; at: string; kind: 'in' | 'out'; person: CardPerson }
  | { result: 'refused'; message: string; person: CardPerson | null };

const CARD_REFUSED = 'That card didn’t work. Use the card HR gave you most recently, or check in with your phone.';

/**
 * A staff card held up to a paired door tablet (or typed by its USB scanner).
 * The card's signature, its version and the person's place on the register
 * are checked, then the scan goes through the same rules as a phone scan:
 * the first of the day is "in" (on time or late), the next "out". A card
 * that can't be tied to a person is refused without a record.
 */
export async function cardScan(
  db: PrismaClient,
  cookie: string | undefined,
  raw: string,
  meta: { userAgent: string | null },
  options: { now: Date; secret: string },
): Promise<CardScanResult> {
  const { now } = options;
  const screen = cookie ? await db.doorScreen.findUnique({ where: { cookieHash: hashSecret(cookie) }, select: { id: true, isActive: true, mode: true } }) : null;
  if (!screen || !screen.isActive) throw new RuleError(403, 'screen_not_paired', 'This screen is not set up. Ask HR for a pairing link.');
  if (screen.mode === 'door_code') throw new RuleError(409, 'cards_off', 'This screen is not set up to read staff cards. HR can switch it on in Check-in codes.');

  const code = parseCode(raw);
  if (code.kind !== 'staff' || !checkStaffMac(options.secret, code)) return { result: 'refused', message: CARD_REFUSED, person: null };
  const employee = await db.employee.findUnique({
    where: { staffId: code.staffId },
    select: {
      id: true,
      isActive: true,
      qrVersion: true,
      staffId: true,
      jobTitle: true,
      department: { select: { name: true } },
      user: { select: { id: true, name: true, personalProfile: { select: { gender: true } } } },
    },
  });
  if (!employee) return { result: 'refused', message: CARD_REFUSED, person: null };
  const person: CardPerson = {
    userId: employee.user.id,
    name: employee.user.name,
    staffId: employee.staffId,
    jobTitle: employee.jobTitle,
    department: employee.department?.name ?? null,
    gender: employee.user.personalProfile?.gender ?? null,
  };
  const userAgent = meta.userAgent ? meta.userAgent.slice(0, 200) : null;
  const base = { employeeId: employee.id, at: now, method: 'staff_card' as const, doorScreenId: screen.id, userAgent, requestId: `card-${randomUUID()}` };

  const refusal: CardRefusalCode | null = code.version !== employee.qrVersion ? 'card_old' : !employee.isActive ? 'card_inactive' : null;
  if (refusal) {
    await db.attendanceScan.create({ data: { ...base, result: 'refused', refusedReason: refusal } });
    return {
      result: 'refused',
      message: refusal === 'card_old' ? 'That card has been replaced by a newer one. Use your new card, or ask HR.' : 'That card is for someone no longer on the staff register.',
      person: refusal === 'card_old' ? person : null,
    };
  }

  const today = dayOf(now);
  const [policy, holidays] = await Promise.all([attendancePolicy(db), holidaysBetween(db, today, today)]);
  const outcome = await db.$transaction(async (tx) => {
    // One scan at a time per person, as for phones.
    await tx.$queryRaw`SELECT id FROM employee WHERE id = ${employee.id} FOR UPDATE`;
    const facts = (await loadFacts(tx, [employee.id], today, today)).get(employee.id)!;
    const last = facts.scans[facts.scans.length - 1];
    if (last && now.getTime() - last.at.getTime() < CARD_REPEAT_MS) return { repeat: true, at: last.at, kind: last.kind } as const;
    const kind = isCheckedIn(effectiveEvents(facts.scans, facts.corrections)) ? ('out' as const) : ('in' as const);
    const scan = await tx.attendanceScan.create({ data: { ...base, result: 'accepted', kind }, select: { id: true } });
    return { repeat: false, scanId: scan.id, kind } as const;
  });
  if (outcome.repeat) return { result: 'repeat', at: outcome.at.toISOString(), kind: outcome.kind, person };

  let late = false;
  if (outcome.kind === 'in') {
    const facts = (await loadFacts(db, [employee.id], today, today)).get(employee.id)!;
    const firstIn = effectiveEvents(facts.scans, facts.corrections).find((e) => e.kind === 'in');
    late = firstIn?.scanId === outcome.scanId && isWorkingDay(today, { restDays: policy.restDays, holidays }) && isLate(now, policy.lateness);
  }
  return { result: outcome.kind, at: now.toISOString(), late, judged: policy.lateness.judged, scanId: outcome.scanId, employeeId: employee.id, person };
}
