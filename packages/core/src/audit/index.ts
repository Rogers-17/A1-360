import type { Prisma, PrismaClient } from '../generated/prisma/client';

/** Every action the audit log records. Add new ones here, not inline. */
export const AUDIT_ACTIONS = [
  'auth.sign_in',
  'auth.sign_out',
  'auth.sign_in_failed',
  'auth.locked',
  'auth.password_changed',
  'auth.session_expired',
  'user.created',
  'user.updated',
  'user.deactivated',
  'role.granted',
  'role.revoked',
  'role.updated',
  // P1 settings
  'company.updated',
  'policy.changed',
  'service_type.created',
  'service_type.updated',
  'question.added',
  'question.moved',
  'question.retired',
  'status.created',
  'status.updated',
  'numbering.changed',
  // P2 people
  'user.reactivated',
  'user.temporary_password_issued',
  'role.created',
  'role.permissions_changed',
  'employee.onboarded',
  'employee.updated',
  'employee.ended',
  'employee.reinstated',
  'department.created',
  'department.updated',
  'profile.updated',
  'profile.photo_changed',
  'profile.photo_removed',
  'access.refused',
  // P3 employee record
  'employee.contract_updated',
  'employee.pay_updated',
  'employee.document_added',
  'employee.document_removed',
  // P3 attendance (scans are their own record and are not copied here)
  'attendance.correction_requested',
  'attendance.correction_made',
  'attendance.correction_approved',
  'attendance.correction_rejected',
  'attendance.screen_created',
  'attendance.screen_updated',
  'attendance.screen_pairing_link',
  'attendance.screen_paired',
  'attendance.screen_unpaired',
  'attendance.code_created',
  'attendance.code_stopped',
  'attendance.phone_move_requested',
  'attendance.phone_moved',
  'attendance.phone_declined',
  'attendance.holiday_added',
  'attendance.holiday_removed',
  'attendance.absence_emails_sent',
  'attendance.email_updated',
  'employee.staff_card_reissued',
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export type AuditInput = {
  action: AuditAction;
  summary: string;
  actorId?: string | null;
  targetType?: string;
  targetId?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  /** Old and new values (only the fields that changed) and the reason given. */
  details?: AuditDetails;
};

export type AuditDetails = {
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  reason?: string | null;
};

const clip = (value: string | null | undefined, max: number) =>
  value ? value.slice(0, max) : null;

/**
 * Writes one audit entry. Never throws: a failed audit write is logged to the
 * server console and the user's action carries on.
 */
export async function audit(db: PrismaClient, entry: AuditInput): Promise<void> {
  try {
    await db.auditEntry.create({
      data: {
        action: entry.action,
        summary: entry.summary.slice(0, 500),
        actorId: entry.actorId ?? null,
        targetType: entry.targetType ?? null,
        targetId: entry.targetId ?? null,
        ipAddress: clip(entry.ipAddress, 64),
        userAgent: clip(entry.userAgent, 500),
        ...(entry.details ? { details: entry.details as Prisma.InputJsonValue } : {}),
      },
    });
  } catch (error) {
    console.error('[audit] could not write entry', entry.action, (error as Error).message);
  }
}

/** The fields whose value differs, as `{ before, after }` holding only those fields. */
export function diffFields<T extends Record<string, unknown>>(
  before: T,
  after: Partial<T>,
): { before: Partial<T>; after: Partial<T>; changed: (keyof T)[] } {
  const changed: (keyof T)[] = [];
  const b: Partial<T> = {};
  const a: Partial<T> = {};
  for (const key of Object.keys(after) as (keyof T)[]) {
    if (after[key] === undefined) continue;
    if (JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null)) {
      changed.push(key);
      b[key] = before[key];
      a[key] = after[key];
    }
  }
  return { before: b, after: a, changed };
}
