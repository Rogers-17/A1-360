/** Session and sign-in rules (P0 decision 5). Times in milliseconds. */
export const AUTH_RULES = {
  sessionMaxAgeMs: 8 * 60 * 60 * 1000,
  idleTimeoutMs: 30 * 60 * 1000,
  maxFailedSignIns: 5,
  lockoutMs: 15 * 60 * 1000,
  minPasswordLength: 10,
  maxPasswordLength: 128,
} as const;

export type PasswordProblem = 'too_short' | 'too_long' | 'same_as_email' | 'same_as_current';

/** Checks a new password. Returns the first problem, or null when it is fine. */
export function checkNewPassword(input: {
  email: string;
  newPassword: string;
  currentPassword?: string;
}): PasswordProblem | null {
  const { email, newPassword, currentPassword } = input;
  if (newPassword.length < AUTH_RULES.minPasswordLength) return 'too_short';
  if (newPassword.length > AUTH_RULES.maxPasswordLength) return 'too_long';
  if (newPassword.trim().toLowerCase() === email.trim().toLowerCase()) return 'same_as_email';
  if (currentPassword !== undefined && newPassword === currentPassword) return 'same_as_current';
  return null;
}

export const PASSWORD_PROBLEM_TEXT: Record<PasswordProblem, string> = {
  too_short: `Use at least ${AUTH_RULES.minPasswordLength} characters.`,
  too_long: `Use at most ${AUTH_RULES.maxPasswordLength} characters.`,
  same_as_email: 'The password cannot be your email address.',
  same_as_current: 'Choose a password different from the current one.',
};

/** Is the account locked at `now`? */
export function isLocked(lockedUntil: Date | null | undefined, now = new Date()): boolean {
  return !!lockedUntil && lockedUntil.getTime() > now.getTime();
}

/**
 * What one more wrong password does: counts it, and locks the account for
 * 15 minutes on the 5th. Returns the new counter and the lock end, if any.
 */
export function registerFailedSignIn(
  failedSignIns: number,
  now = new Date(),
): { failedSignIns: number; lockedUntil: Date | null } {
  const next = failedSignIns + 1;
  if (next >= AUTH_RULES.maxFailedSignIns) {
    return { failedSignIns: 0, lockedUntil: new Date(now.getTime() + AUTH_RULES.lockoutMs) };
  }
  return { failedSignIns: next, lockedUntil: null };
}

/**
 * Is a session still valid? It ends 8 h after it began, or after 30 min with
 * no activity, whichever comes first.
 */
export function sessionState(
  session: { createdAt: Date; lastActivityAt: Date },
  now = new Date(),
): 'ok' | 'expired' | 'idle' {
  if (now.getTime() - session.createdAt.getTime() >= AUTH_RULES.sessionMaxAgeMs) return 'expired';
  if (now.getTime() - session.lastActivityAt.getTime() >= AUTH_RULES.idleTimeoutMs) return 'idle';
  return 'ok';
}
