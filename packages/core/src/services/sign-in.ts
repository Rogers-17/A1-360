import type { PrismaClient } from '../generated/prisma/client';
import { isLocked, registerFailedSignIn } from '../auth/password-rules';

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

/** Counts a wrong password; returns the lock end when this one locked the account. */
export async function recordFailedSignIn(db: PrismaClient, userId: string, now: Date): Promise<Date | null> {
  const profile = await db.userProfile.findUnique({ where: { userId }, select: { failedSignIns: true } });
  const next = registerFailedSignIn(profile?.failedSignIns ?? 0, now);
  await db.userProfile.update({ where: { userId }, data: next });
  return next.lockedUntil;
}

export async function recordSuccessfulSignIn(db: PrismaClient, userId: string, now: Date): Promise<void> {
  await db.userProfile.update({
    where: { userId },
    data: { failedSignIns: 0, lockedUntil: null, lastSignInAt: now },
  });
}
