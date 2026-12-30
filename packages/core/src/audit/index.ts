import type { PrismaClient } from '../generated/prisma/client';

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
      },
    });
  } catch (error) {
    console.error('[audit] could not write entry', entry.action, (error as Error).message);
  }
}
