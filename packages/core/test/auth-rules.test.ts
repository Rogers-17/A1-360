import { describe, expect, it } from 'vitest';
import { AUTH_RULES, checkNewPassword, isLocked, registerFailedSignIn, sessionState } from '../src/auth';

const t0 = new Date('2026-12-30T08:00:00Z');
const plus = (ms: number) => new Date(t0.getTime() + ms);
const MIN = 60 * 1000;

describe('lockout', () => {
  it('locks for 15 minutes on the 5th wrong password', () => {
    let failed = 0;
    for (let i = 1; i <= 4; i++) {
      const next = registerFailedSignIn(failed, t0);
      expect(next.lockedUntil).toBeNull();
      failed = next.failedSignIns;
    }
    expect(failed).toBe(4);
    const fifth = registerFailedSignIn(failed, t0);
    expect(fifth.lockedUntil?.getTime()).toBe(t0.getTime() + 15 * MIN);
    expect(fifth.failedSignIns).toBe(0);
  });

  it('is locked until the time passes', () => {
    const until = plus(15 * MIN);
    expect(isLocked(until, plus(14 * MIN))).toBe(true);
    expect(isLocked(until, plus(15 * MIN))).toBe(false);
    expect(isLocked(null, t0)).toBe(false);
  });
});

describe('session limits', () => {
  it('ends after 30 minutes idle', () => {
    expect(sessionState({ createdAt: t0, lastActivityAt: t0 }, plus(29 * MIN))).toBe('ok');
    expect(sessionState({ createdAt: t0, lastActivityAt: t0 }, plus(30 * MIN))).toBe('idle');
  });

  it('ends 8 hours after sign-in even when active', () => {
    const active = plus(8 * 60 * MIN - MIN);
    expect(sessionState({ createdAt: t0, lastActivityAt: active }, plus(8 * 60 * MIN))).toBe('expired');
  });
});

describe('new password rules', () => {
  const email = 'Staff.Member@example.test';
  it('needs at least 10 characters', () => {
    expect(AUTH_RULES.minPasswordLength).toBe(10);
    expect(checkNewPassword({ email, newPassword: 'short' })).toBe('too_short');
  });
  it('may not be the email address', () => {
    expect(checkNewPassword({ email, newPassword: 'staff.member@example.test' })).toBe('same_as_email');
  });
  it('must differ from the current one', () => {
    expect(checkNewPassword({ email, newPassword: 'long enough pw', currentPassword: 'long enough pw' })).toBe('same_as_current');
  });
  it('accepts a good password', () => {
    expect(checkNewPassword({ email, newPassword: 'a good long password', currentPassword: 'temporary-1' })).toBeNull();
  });
});
