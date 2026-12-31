import { randomInt } from 'node:crypto';

/**
 * Pure rules for people records (P2), ported from Palm Nova's accounts and hr
 * apps. No database here, so each rule is tested on its own.
 */

/** Palm Nova's alphabet: no 0, O, 1, l or I, which are easy to misread aloud. */
export const TEMP_PASSWORD_ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const TEMP_PASSWORD_LENGTH = 12;

/** A temporary password, from the OS's secure random source. */
export function generateTemporaryPassword(pick: (max: number) => number = randomInt): string {
  let out = '';
  for (let i = 0; i < TEMP_PASSWORD_LENGTH; i++) out += TEMP_PASSWORD_ALPHABET[pick(TEMP_PASSWORD_ALPHABET.length)];
  return out;
}

/** Department names: inner whitespace collapsed, so "Field  Ops" and "Field Ops" are one name. */
export const normaliseName = (value: string) => value.trim().replace(/\s+/g, ' ');

/**
 * Would making `supervisorId` the supervisor of `employeeId` create a loop?
 * Walks up from the proposed supervisor; reaching the employee means yes.
 * `supervisorOf` maps every employee id to their current supervisor id.
 */
export function createsSupervisorLoop(
  employeeId: number,
  supervisorId: number,
  supervisorOf: ReadonlyMap<number, number | null>,
): boolean {
  if (employeeId === supervisorId) return true;
  const seen = new Set<number>();
  let current: number | null | undefined = supervisorId;
  while (current != null && !seen.has(current)) {
    if (current === employeeId) return true;
    seen.add(current);
    current = supervisorOf.get(current) ?? null;
  }
  return false;
}

export type EmploymentStatus = 'active' | 'probation' | 'left';

/**
 * The status shown on the staff list (canvas HR: Active, Probation, Left).
 * On probation: a probation contract (until HR changes the contract type),
 * or any contract whose probation end date is still ahead (today counts).
 */
export function employmentStatus(
  e: { isActive: boolean; contractType: string; probationEndsOn: string | null },
  today: string,
): EmploymentStatus {
  if (!e.isActive) return 'left';
  if (e.contractType === 'probation') return 'probation';
  return e.probationEndsOn && e.probationEndsOn >= today ? 'probation' : 'active';
}

/** Whole years between a date of birth and a day (both YYYY-MM-DD). */
export function ageOn(dateOfBirth: string, day: string): number {
  const [by, bm, bd] = dateOfBirth.split('-').map(Number) as [number, number, number];
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

/** Palm Nova's date-of-birth checks. Returns the message, or null when fine. */
export function checkDateOfBirth(dateOfBirth: string, today: string): string | null {
  if (dateOfBirth >= today) return 'A date of birth has to be in the past.';
  const age = ageOn(dateOfBirth, today);
  if (age < 16 || age > 100) return `Check the year: that would make you ${age} years old.`;
  return null;
}

export const PHONE_PATTERN = /^\+?[0-9 ]{6,20}$/;
export const PHONE_MESSAGE = 'Use digits and spaces, with an optional + at the start.';

export type LinkKind = 'linkedin' | 'x' | 'facebook' | 'website';

const LINK_HOSTS: Record<Exclude<LinkKind, 'website'>, { hosts: string[]; label: string }> = {
  linkedin: { hosts: ['linkedin.com'], label: 'linkedin.com' },
  x: { hosts: ['x.com', 'twitter.com'], label: 'x.com' },
  facebook: { hosts: ['facebook.com', 'fb.com'], label: 'facebook.com' },
};

/**
 * A profile link: a pasted address without a scheme gets https:// added;
 * other schemes are refused; social links must be on their own site.
 */
export function normaliseLink(kind: LinkKind, raw: string): { ok: true; value: string } | { ok: false; message: string } {
  const trimmed = raw.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  if (!/^https:\/\//i.test(withScheme)) return { ok: false, message: 'Links must start with https://' };
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return { ok: false, message: 'That is not a web address.' };
  }
  if (kind !== 'website') {
    const rule = LINK_HOSTS[kind];
    const host = url.hostname.toLowerCase();
    if (!rule.hosts.some((h) => host === h || host.endsWith(`.${h}`))) {
      return { ok: false, message: `That is not a ${rule.label} address.` };
    }
  }
  return { ok: true, value: url.toString() };
}
