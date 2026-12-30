import type { PrismaClient } from '../generated/prisma/client';
import { AUTH_RULES, isLocked } from '../auth/password-rules';

export type SignInGate =
  | { kind: 'unknown' }
  | { kind: 'inactive'; userId: string }
  | { kind: 'locked'; userId: string; lockedUntil: Date }
  | { kind: 'open'; userId: string };

/** Before a password is checked: is this account allowed to try? */
export async function signInGate(db: PrismaClient, email: string, now: Date): Promise<SignInGate> {
  const user = await db.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: { id: true, profile: { select: { isActive: true, lockedUntil: true } } },
  });
  if (!user) return { kind: 'unknown' };
  if (!user.profile?.isActive) return { kind: 'inactive', userId: user.id };
  if (isLocked(user.profile.lockedUntil, now)) {
    return { kind: 'locked', userId: user.id, lockedUntil: user.profile.lockedUntil! };
  }
  return { kind: 'open', userId: user.id };
}

/**
 * Counts a wrong password; returns the lock end when this one locked the
 * account. The count is incremented in the database (never read, then
 * written), so parallel wrong guesses can't slip past the lock; only the
 * request whose conditional update wins sets the lock.
 */
export async function recordFailedSignIn(db: PrismaClient, userId: string, now: Date): Promise<Date | null> {
  const { failedSignIns } = await db.userProfile.update({
    where: { userId },
    data: { failedSignIns: { increment: 1 } },
    select: { failedSignIns: true },
  });
  if (failedSignIns < AUTH_RULES.maxFailedSignIns) return null;
  const lockedUntil = new Date(now.getTime() + AUTH_RULES.lockoutMs);
  const locked = await db.userProfile.updateMany({
    where: { userId, failedSignIns: { gte: AUTH_RULES.maxFailedSignIns } },
    data: { failedSignIns: 0, lockedUntil },
  });
  return locked.count > 0 ? lockedUntil : null;
}

export async function recordSuccessfulSignIn(db: PrismaClient, userId: string, now: Date): Promise<void> {
  await db.userProfile.update({
    where: { userId },
    data: { failedSignIns: 0, lockedUntil: null, lastSignInAt: now },
  });
}
