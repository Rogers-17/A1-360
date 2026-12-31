import type { PrismaClient } from '../../generated/prisma/client';
import { staffToken } from '../../attendance/tokens';
import { audit } from '../../audit';
import { can } from '../../auth/permissions';
import { conflict, notFound } from '../errors';
import { qrSvg } from '../attendance/codes';
import type { PeopleActor } from './access';

/**
 * The staff ID card (P3d): photo, name, staff ID, job and department, with
 * a QR code holding the signed staff token. Everyone sees their own card;
 * printing or reissuing anyone else's needs manage_attendance_codes (HR, CEO).
 */
export type StaffCardView = {
  employeeId: number;
  userId: string;
  name: string;
  staffId: string;
  jobTitle: string;
  department: string | null;
  photoUpdatedAt: string | null;
  version: number;
  isActive: boolean;
  /** The QR picture; null once employment has ended (the card no longer works). */
  svg: string | null;
  /** manage_attendance_codes: may print and reissue cards. */
  canManage: boolean;
};

const cardSelect = {
  id: true,
  userId: true,
  staffId: true,
  jobTitle: true,
  isActive: true,
  qrVersion: true,
  department: { select: { name: true } },
  user: { select: { name: true, personalProfile: { select: { photoKey: true, photoUpdatedAt: true } } } },
} as const;

async function toCard(
  e: NonNullable<Awaited<ReturnType<typeof findCard>>>,
  secret: string,
  canManage: boolean,
): Promise<StaffCardView> {
  const p = e.user.personalProfile;
  return {
    employeeId: e.id,
    userId: e.userId,
    name: e.user.name,
    staffId: e.staffId,
    jobTitle: e.jobTitle,
    department: e.department?.name ?? null,
    photoUpdatedAt: p?.photoKey && p.photoUpdatedAt ? p.photoUpdatedAt.toISOString() : null,
    version: e.qrVersion,
    isActive: e.isActive,
    svg: e.isActive ? await qrSvg(staffToken(secret, e.staffId, e.qrVersion)) : null,
    canManage,
  };
}

const findCard = (db: PrismaClient, where: { id: number } | { userId: string }) => db.employee.findUnique({ where, select: cardSelect });

/** One person's card: their own, or anyone's for manage_attendance_codes. Otherwise 404, like a missing record. */
export async function getStaffCard(db: PrismaClient, actor: PeopleActor, employeeId: number, secret: string): Promise<StaffCardView> {
  const canManage = can(actor.permissions, 'manage_attendance_codes');
  const e = await findCard(db, { id: employeeId });
  if (!e || (!canManage && e.userId !== actor.userId)) throw notFound('That staff card is not available to you.');
  return toCard(e, secret, canManage);
}

/** The signed-in person's own card, or null when they have no staff record. */
export async function getOwnStaffCard(db: PrismaClient, actor: PeopleActor, secret: string): Promise<StaffCardView | null> {
  const e = await findCard(db, { userId: actor.userId });
  return e ? toCard(e, secret, can(actor.permissions, 'manage_attendance_codes')) : null;
}

/**
 * A new QR code for a lost or copied card: the version goes up, so every
 * older card stops working at once. Needs a reason; audited.
 */
export async function reissueStaffCard(db: PrismaClient, actor: PeopleActor, employeeId: number, reason: string): Promise<{ version: number }> {
  if (!can(actor.permissions, 'manage_attendance_codes')) throw notFound('That staff card is not available to you.');
  const e = await db.employee.findUnique({ where: { id: employeeId }, select: { isActive: true, qrVersion: true, user: { select: { name: true } } } });
  if (!e) throw notFound('That employee is not on the register.');
  if (!e.isActive) throw conflict('Their employment has ended, so they have no card to reissue.');
  const updated = await db.employee.update({ where: { id: employeeId }, data: { qrVersion: { increment: 1 } }, select: { qrVersion: true } });
  await audit(db, {
    actorId: actor.userId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    action: 'employee.staff_card_reissued',
    targetType: 'employee',
    targetId: String(employeeId),
    summary: `Reissued the staff card QR code for ${e.user.name} (version ${updated.qrVersion}); older cards no longer work`,
    details: { before: { qrVersion: e.qrVersion }, after: { qrVersion: updated.qrVersion }, reason },
  });
  return { version: updated.qrVersion };
}
