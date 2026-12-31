import QRCode from 'qrcode';
import type { PrismaClient } from '../../generated/prisma/client';
import { isLate, isWorkingDay } from '../../attendance/days';
import { addDays, dayOf, nextDay, startOfDay } from '../../attendance/time';
import { checkInUrl, doorToken, hashSecret, newPrintedToken, newSecret, windowEndsAt, windowOf } from '../../attendance/tokens';
import { audit } from '../../audit';
import { conflict, invalid, notFound, RuleError, type Actor } from '../errors';
import { attendancePolicy, holidaysBetween, METHOD_LABELS, type AttendancePolicy } from './common';
import { attendanceEmails, type AttendanceEmailView } from './emails';

/**
 * Check-in codes (canvas CheckInCodes and CheckInScreen): door screens that
 * show a rotating code, printed fallback codes, phone change requests and
 * today's scans. Everything here needs manage_attendance_codes, except the
 * door screen's own code, which needs the screen's cookie.
 */

/** A screen counts as online if it asked for a code in the last two minutes. */
const ONLINE_MS = 2 * 60_000;
const PAIRING_MS = 15 * 60_000;

/** The QR picture as an SVG string. Medium error correction survives a scuffed print. */
export const qrSvg = (text: string) => QRCode.toString(text, { type: 'svg', errorCorrectionLevel: 'M', margin: 1, color: { dark: '#140F39', light: '#FFFFFF' } });

const meta = (actor: Actor) => ({ actorId: actor.userId, ipAddress: actor.ipAddress, userAgent: actor.userAgent });

// Door screens -----------------------------------------------------------------

export type ScreenView = {
  id: number;
  name: string;
  place: string;
  rotationSeconds: number;
  /** Show the changing code, read staff cards, or both (P3d Stage 5). */
  mode: ScreenMode;
  camera: ScreenCamera;
  isActive: boolean;
  paired: boolean;
  online: boolean;
  lastSeenAt: string | null;
  /** Minutes since a paired, switched-on screen was last seen, when it is offline. */
  offlineMinutes: number | null;
  pairingPending: boolean;
  /** The last accepted scan through this screen (canvas "Last scan"), filled in on the overview. */
  lastScan: { at: string; name: string } | null;
};

export type ScreenMode = 'door_code' | 'staff_cards' | 'both';
export type ScreenCamera = 'front' | 'back';
type ScreenFields = { name: string; place: string; rotationSeconds: number; mode: ScreenMode; camera: ScreenCamera };

const screenView = (s: { id: number; name: string; place: string; rotationSeconds: number; mode: ScreenMode; camera: ScreenCamera; isActive: boolean; cookieHash: string | null; lastSeenAt: Date | null; pairingHash: string | null; pairingExpiresAt: Date | null }, now: Date): ScreenView => ({
  id: s.id,
  name: s.name,
  place: s.place,
  rotationSeconds: s.rotationSeconds,
  mode: s.mode,
  camera: s.camera,
  isActive: s.isActive,
  paired: !!s.cookieHash,
  online: !!s.cookieHash && s.isActive && !!s.lastSeenAt && now.getTime() - s.lastSeenAt.getTime() < ONLINE_MS,
  lastSeenAt: s.lastSeenAt?.toISOString() ?? null,
  offlineMinutes:
    s.cookieHash && s.isActive && s.lastSeenAt && now.getTime() - s.lastSeenAt.getTime() >= ONLINE_MS ? Math.round((now.getTime() - s.lastSeenAt.getTime()) / 60_000) : null,
  pairingPending: !!s.pairingHash && !!s.pairingExpiresAt && s.pairingExpiresAt > now,
  lastScan: null,
});

export async function createScreen(db: PrismaClient, actor: Actor, input: ScreenFields, now: Date): Promise<ScreenView> {
  const s = await db.doorScreen.create({ data: { ...input, createdById: actor.userId } });
  await audit(db, { ...meta(actor), action: 'attendance.screen_created', targetType: 'door_screen', targetId: String(s.id), summary: `Added door screen "${s.name}" (${s.place})` });
  return screenView(s, now);
}

export async function updateScreen(
  db: PrismaClient,
  actor: Actor,
  id: number,
  input: ScreenFields & { isActive: boolean },
  now: Date,
): Promise<ScreenView> {
  const before = await db.doorScreen.findUnique({ where: { id } });
  if (!before) throw notFound('No such door screen.');
  const s = await db.doorScreen.update({ where: { id }, data: input });
  await audit(db, {
    ...meta(actor),
    action: 'attendance.screen_updated',
    targetType: 'door_screen',
    targetId: String(id),
    summary: `Changed door screen "${s.name}"`,
    details: {
      before: { name: before.name, place: before.place, rotationSeconds: before.rotationSeconds, mode: before.mode, camera: before.camera, isActive: before.isActive },
      after: input,
    },
  });
  return screenView(s, now);
}

/** A one-time link to open on the tablet, valid 15 minutes. Shown once; only its hash is kept. */
export async function screenPairingLink(db: PrismaClient, actor: Actor, id: number, appUrl: string, now: Date): Promise<{ link: string; expiresAt: string }> {
  const s = await db.doorScreen.findUnique({ where: { id }, select: { id: true, name: true, isActive: true } });
  if (!s) throw notFound('No such door screen.');
  if (!s.isActive) throw conflict('Switch the screen back on first.');
  const token = newSecret();
  const expiresAt = new Date(now.getTime() + PAIRING_MS);
  await db.doorScreen.update({ where: { id }, data: { pairingHash: hashSecret(token), pairingExpiresAt: expiresAt } });
  await audit(db, { ...meta(actor), action: 'attendance.screen_pairing_link', targetType: 'door_screen', targetId: String(id), summary: `Made a pairing link for door screen "${s.name}"` });
  return { link: `${appUrl.replace(/\/+$/, '')}/door?pair=${encodeURIComponent(token)}`, expiresAt: expiresAt.toISOString() };
}

/** The tablet opens the pairing link: it gets a new screen cookie, and any earlier one stops working. */
export async function pairScreen(db: PrismaClient, token: string, now: Date, meta: { ipAddress?: string | null; userAgent?: string | null }): Promise<{ cookie: string }> {
  const s = await db.doorScreen.findUnique({ where: { pairingHash: hashSecret(token) }, select: { id: true, name: true, pairingExpiresAt: true, isActive: true } });
  if (!s || !s.isActive || !s.pairingExpiresAt || s.pairingExpiresAt <= now) {
    throw new RuleError(400, 'pairing_expired', 'This pairing link has expired or was already used. Make a new one in HR → Check-in codes.');
  }
  const cookie = newSecret();
  await db.doorScreen.update({ where: { id: s.id }, data: { cookieHash: hashSecret(cookie), pairingHash: null, pairingExpiresAt: null, pairedAt: now, lastSeenAt: now } });
  await audit(db, { action: 'attendance.screen_paired', targetType: 'door_screen', targetId: String(s.id), summary: `Door screen "${s.name}" was paired`, ...meta });
  return { cookie };
}

export async function unpairScreen(db: PrismaClient, actor: Actor, id: number): Promise<void> {
  const s = await db.doorScreen.findUnique({ where: { id }, select: { name: true } });
  if (!s) throw notFound('No such door screen.');
  await db.doorScreen.update({ where: { id }, data: { cookieHash: null, pairingHash: null, pairingExpiresAt: null, pairedAt: null } });
  await audit(db, { ...meta(actor), action: 'attendance.screen_unpaired', targetType: 'door_screen', targetId: String(id), summary: `Unpaired door screen "${s.name}"` });
}

export type DoorCode = {
  svg: string;
  expiresAt: string;
  serverTime: string;
  rotationSeconds: number;
  /** What the tablet shows: the code, the staff card reader, or both. */
  mode: ScreenMode;
  camera: ScreenCamera;
  screen: { name: string; place: string };
  /** The last check-ins here today (canvas CheckInScreen "Last check-ins here"). */
  recent: { name: string; department: string | null; at: string; kind: 'in' | 'out'; late: boolean }[];
  /** Accepted scans at this screen today. */
  todayCount: number;
  rule: { judged: boolean; start: string | null; lateFrom: string | null; draft: boolean };
};

/** What the door screen shows now. Only a paired, switched-on screen gets one. */
export async function currentDoorCode(db: PrismaClient, cookie: string | undefined, secret: string, appUrl: string, now: Date): Promise<DoorCode> {
  const s = cookie ? await db.doorScreen.findUnique({ where: { cookieHash: hashSecret(cookie) } }) : null;
  if (!s || !s.isActive) throw new RuleError(403, 'screen_not_paired', 'This screen is not set up. Ask HR for a pairing link.');
  if (!s.lastSeenAt || now.getTime() - s.lastSeenAt.getTime() > 30_000) {
    await db.doorScreen.update({ where: { id: s.id }, data: { lastSeenAt: now } });
  }
  const window = windowOf(now, s.rotationSeconds);
  const today = dayOf(now);
  const here = { doorScreenId: s.id, result: 'accepted' as const, at: { gte: startOfDay(today) } };
  const [svg, policy, holidays, recent, todayCount] = await Promise.all([
    qrSvg(checkInUrl(appUrl, doorToken(secret, s.id, window))),
    attendancePolicy(db),
    holidaysBetween(db, today, today),
    db.attendanceScan.findMany({
      where: here,
      orderBy: { at: 'desc' },
      take: 6,
      select: { at: true, kind: true, employeeId: true, employee: { select: { department: { select: { name: true } }, user: { select: { name: true } } } } },
    }),
    db.attendanceScan.count({ where: here }),
  ]);
  // Late = the person's first check-in today, after the late line, on a working day (as check-in judges it).
  const firstIns = recent.length
    ? await db.attendanceScan.groupBy({
        by: ['employeeId'],
        where: { employeeId: { in: [...new Set(recent.map((r) => r.employeeId))] }, result: 'accepted', kind: 'in', at: { gte: startOfDay(today) } },
        _min: { at: true },
      })
    : [];
  const firstIn = new Map(firstIns.map((f) => [f.employeeId, f._min.at?.getTime()]));
  const working = isWorkingDay(today, { restDays: policy.restDays, holidays });
  const l = policy.lateness;
  const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  return {
    svg,
    expiresAt: windowEndsAt(window, s.rotationSeconds).toISOString(),
    serverTime: now.toISOString(),
    rotationSeconds: s.rotationSeconds,
    mode: s.mode,
    camera: s.camera,
    screen: { name: s.name, place: s.place },
    recent: recent.map((r) => {
      const kind = r.kind ?? 'in';
      const late = kind === 'in' && working && firstIn.get(r.employeeId) === r.at.getTime() && isLate(r.at, l);
      return { name: r.employee.user.name, department: r.employee.department?.name ?? null, at: r.at.toISOString(), kind, late };
    }),
    todayCount,
    rule: l.judged ? { judged: true, start: hhmm(l.startMinutes), lateFrom: l.lateFrom, draft: policy.latenessDraft } : { judged: false, start: null, lateFrom: null, draft: false },
  };
}

// Printed codes ----------------------------------------------------------------

export type PrintedCodeView = {
  id: number;
  place: string;
  version: number;
  validUntil: string;
  status: 'active' | 'expired' | 'stopped';
  createdBy: string | null;
  createdAt: string;
  stoppedAt: string | null;
  scans: number;
};

const printedStatus = (c: { stoppedAt: Date | null; validUntil: Date }, today: string): PrintedCodeView['status'] =>
  c.stoppedAt ? 'stopped' : dayOf(c.validUntil) < today ? 'expired' : 'active';

/** A new printed code for a place. The place's current code stops at once. */
export async function createPrintedCode(db: PrismaClient, actor: Actor, input: { place: string; validUntil: string }, now: Date): Promise<PrintedCodeView> {
  const today = dayOf(now);
  if (input.validUntil < today) throw invalid({ validUntil: 'Choose today or a later day.' });
  if (input.validUntil > addDays(today, 366)) throw invalid({ validUntil: 'A printed code can last a year at most. Print a new one then.' });
  const created = await db.$transaction(async (tx) => {
    const last = await tx.printedCode.findFirst({ where: { place: input.place }, orderBy: { version: 'desc' }, select: { version: true } });
    const stopped = await tx.printedCode.updateMany({
      where: { place: input.place, stoppedAt: null },
      data: { stoppedAt: now, stoppedById: actor.userId, stopReason: 'Replaced by a new version' },
    });
    const code = await tx.printedCode.create({
      data: { place: input.place, version: (last?.version ?? 0) + 1, token: newPrintedToken(), validUntil: startOfDay(input.validUntil), createdById: actor.userId },
      select: { id: true, place: true, version: true, validUntil: true, stoppedAt: true, createdAt: true, createdBy: { select: { name: true } } },
    });
    return { code, stopped: stopped.count };
  });
  const c = created.code;
  await audit(db, {
    ...meta(actor),
    action: 'attendance.code_created',
    targetType: 'printed_code',
    targetId: String(c.id),
    summary: `Made printed code version ${c.version} for ${c.place}, valid until ${input.validUntil}${created.stopped ? ' (the previous one stopped)' : ''}`,
  });
  return { id: c.id, place: c.place, version: c.version, validUntil: input.validUntil, status: printedStatus(c, today), createdBy: c.createdBy?.name ?? null, createdAt: c.createdAt.toISOString(), stoppedAt: null, scans: 0 };
}

export async function stopPrintedCode(db: PrismaClient, actor: Actor, id: number, reason: string, now: Date): Promise<void> {
  const c = await db.printedCode.findUnique({ where: { id }, select: { place: true, version: true, stoppedAt: true } });
  if (!c) throw notFound('No such printed code.');
  if (c.stoppedAt) throw conflict('This code was already stopped.');
  await db.printedCode.update({ where: { id }, data: { stoppedAt: now, stoppedById: actor.userId, stopReason: reason || null } });
  await audit(db, {
    ...meta(actor),
    action: 'attendance.code_stopped',
    targetType: 'printed_code',
    targetId: String(id),
    summary: `Stopped printed code version ${c.version} for ${c.place}`,
    details: { reason: reason || null },
  });
}

export type PrintSheet = { place: string; version: number; validUntil: string; createdBy: string | null; createdAt: string; status: PrintedCodeView['status']; svg: string };

/** The A4 sheet: the QR and what it is for. A stopped or expired code still prints, marked so. */
export async function printSheet(db: PrismaClient, id: number, appUrl: string, now: Date): Promise<PrintSheet> {
  const c = await db.printedCode.findUnique({ where: { id }, select: { place: true, version: true, token: true, validUntil: true, stoppedAt: true, createdAt: true, createdBy: { select: { name: true } } } });
  if (!c) throw notFound('No such printed code.');
  return {
    place: c.place,
    version: c.version,
    validUntil: dayOf(c.validUntil),
    createdBy: c.createdBy?.name ?? null,
    createdAt: c.createdAt.toISOString(),
    status: printedStatus(c, dayOf(now)),
    svg: await qrSvg(checkInUrl(appUrl, `p1.${c.token}`)),
  };
}

// Phone change requests --------------------------------------------------------

export async function decidePhoneRequest(db: PrismaClient, actor: Actor, id: number, decision: 'move' | 'decline', now: Date): Promise<void> {
  const r = await db.phoneChangeRequest.findUnique({ where: { id }, select: { id: true, userId: true, deviceHash: true, status: true, user: { select: { name: true } } } });
  if (!r) throw notFound('No such request.');
  if (r.status !== 'pending') throw conflict('This request was already decided.');
  await db.$transaction(async (tx) => {
    const changed = await tx.phoneChangeRequest.updateMany({
      where: { id, status: 'pending' },
      data: { status: decision === 'move' ? 'moved' : 'declined', decidedById: actor.userId, decidedAt: now },
    });
    if (changed.count === 0) throw conflict('Someone else has just decided this request.');
    if (decision === 'move') {
      await tx.attendanceDevice.upsert({ where: { userId: r.userId }, create: { userId: r.userId, deviceHash: r.deviceHash, tiedAt: now }, update: { deviceHash: r.deviceHash, tiedAt: now } });
    }
  });
  await audit(db, {
    ...meta(actor),
    action: decision === 'move' ? 'attendance.phone_moved' : 'attendance.phone_declined',
    targetType: 'user',
    targetId: r.userId,
    summary: decision === 'move' ? `Moved ${r.user.name}’s check-in to their new phone` : `Declined ${r.user.name}’s request to move their check-in phone`,
  });
}

// Overview ---------------------------------------------------------------------

export type ScanLogRow = {
  id: number;
  at: string;
  name: string;
  staffId: string;
  result: 'accepted' | 'refused';
  kind: 'in' | 'out' | null;
  method: string | null;
  /** The method's key, for the log's filter chips. */
  methodKey: 'door_screen' | 'printed_code' | 'staff_card' | null;
  where: string | null;
  refusedReason: string | null;
  /** The last four characters of the phone's hash, to tell phones apart without identifying them. */
  device: string | null;
};

export type CodesOverview = {
  kpis: {
    doorScans: number;
    printedScans: number;
    cardScans: number;
    /** People checked in today, by how their first check-in was made. */
    checkedIn: { total: number; door: number; printed: number; card: number };
    late: number;
    refused: number;
    screensOnline: number;
    screens: number;
    phoneRequests: number;
  };
  screens: ScreenView[];
  printedCodes: PrintedCodeView[];
  phoneRequests: { id: number; name: string; staffId: string | null; createdAt: string }[];
  scans: ScanLogRow[];
  rules: AttendancePolicy;
  emails: AttendanceEmailView[];
};

export async function codesOverview(db: PrismaClient, now: Date): Promise<CodesOverview> {
  const today = dayOf(now);
  const range = { gte: startOfDay(today), lt: startOfDay(nextDay(today)) };
  const [screens, codes, requests, scans, policy, emails] = await Promise.all([
    db.doorScreen.findMany({ orderBy: [{ isActive: 'desc' }, { name: 'asc' }] }),
    db.printedCode.findMany({
      orderBy: [{ place: 'asc' }, { version: 'desc' }],
      take: 100,
      select: { id: true, place: true, version: true, validUntil: true, stoppedAt: true, createdAt: true, createdBy: { select: { name: true } }, _count: { select: { scans: true } } },
    }),
    db.phoneChangeRequest.findMany({
      where: { status: 'pending' },
      orderBy: { createdAt: 'asc' },
      select: { id: true, createdAt: true, user: { select: { name: true, employee: { select: { staffId: true } } } } },
    }),
    db.attendanceScan.findMany({
      where: { at: range },
      orderBy: { at: 'desc' },
      take: 200,
      select: {
        id: true,
        at: true,
        result: true,
        kind: true,
        method: true,
        refusedReason: true,
        deviceHash: true,
        doorScreen: { select: { name: true } },
        printedCode: { select: { place: true, version: true } },
        employee: { select: { staffId: true, user: { select: { name: true } } } },
      },
    }),
    attendancePolicy(db),
    attendanceEmails(db),
  ]);
  // The last scan through each screen, any day.
  const lastScans = screens.length
    ? await db.attendanceScan.findMany({
        where: { doorScreenId: { in: screens.map((s) => s.id) }, result: 'accepted' },
        orderBy: { at: 'desc' },
        distinct: ['doorScreenId'],
        select: { doorScreenId: true, at: true, employee: { select: { user: { select: { name: true } } } } },
      })
    : [];
  const lastBy = new Map(lastScans.map((x) => [x.doorScreenId, { at: x.at.toISOString(), name: x.employee.user.name }]));
  const screenViews = screens.map((s) => ({ ...screenView(s, now), lastScan: lastBy.get(s.id) ?? null }));
  const accepted = scans.filter((s) => s.result === 'accepted');
  // Late today: first check-ins after the late line, from the log (a quick tile; the roll-call has the corrected figure).
  const firstIn = new Map<string, { at: Date; method: string | null }>();
  for (const s of [...accepted].reverse()) if (s.kind === 'in' && !firstIn.has(s.employee.staffId)) firstIn.set(s.employee.staffId, { at: s.at, method: s.method });
  const l = policy.lateness;
  const late = l.judged ? [...firstIn.values()].filter(({ at }) => at.getUTCHours() * 60 + at.getUTCMinutes() > l.startMinutes + l.graceMinutes).length : 0;
  const firsts = [...firstIn.values()];
  return {
    kpis: {
      doorScans: accepted.filter((s) => s.method === 'door_screen').length,
      printedScans: accepted.filter((s) => s.method === 'printed_code').length,
      cardScans: accepted.filter((s) => s.method === 'staff_card').length,
      checkedIn: {
        total: firsts.length,
        door: firsts.filter((f) => f.method === 'door_screen').length,
        printed: firsts.filter((f) => f.method === 'printed_code').length,
        card: firsts.filter((f) => f.method === 'staff_card').length,
      },
      late,
      refused: scans.length - accepted.length,
      screensOnline: screenViews.filter((s) => s.online).length,
      screens: screenViews.filter((s) => s.isActive).length,
      phoneRequests: requests.length,
    },
    screens: screenViews,
    printedCodes: codes.map((c) => ({
      id: c.id,
      place: c.place,
      version: c.version,
      validUntil: dayOf(c.validUntil),
      status: printedStatus(c, today),
      createdBy: c.createdBy?.name ?? null,
      createdAt: c.createdAt.toISOString(),
      stoppedAt: c.stoppedAt?.toISOString() ?? null,
      scans: c._count.scans,
    })),
    phoneRequests: requests.map((r) => ({ id: r.id, name: r.user.name, staffId: r.user.employee?.staffId ?? null, createdAt: r.createdAt.toISOString() })),
    scans: scans.map((s) => ({
      id: s.id,
      at: s.at.toISOString(),
      name: s.employee.user.name,
      staffId: s.employee.staffId,
      result: s.result,
      kind: s.kind,
      method: s.method ? METHOD_LABELS[s.method] : null,
      methodKey: s.method,
      where: s.doorScreen?.name ?? (s.printedCode ? `${s.printedCode.place} (printed v${s.printedCode.version})` : null),
      refusedReason: s.refusedReason,
      device: s.deviceHash ? s.deviceHash.slice(-4) : null,
    })),
    rules: policy,
    emails,
  };
}
