import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

/**
 * What the check-in QR codes hold.
 *
 *  - Door screen: `d1.<screenId>.<window>.<mac>`. The window is the current
 *    slot of `rotationSeconds`; the mac is an HMAC-SHA256 of the screen and
 *    window under ATTENDANCE_QR_SECRET, cut to 22 characters (132 bits). The
 *    current and the previous window are accepted, so a code works for one
 *    to two rotations: a forwarded photo of the screen goes stale in seconds.
 *  - Printed code: `p1.<32 hex>`, a random 128-bit token stored on the code.
 *
 * Palm Nova's code was a static UUID valid for weeks, with a 30-bit typed
 * short code and no rate limit.
 */
export const ROTATION_CHOICES = [15, 20, 30, 60] as const;

export const windowOf = (now: Date, rotationSeconds: number) => Math.floor(now.getTime() / 1000 / rotationSeconds);

const mac = (secret: string, screenId: number, window: number) =>
  createHmac('sha256', secret).update(`door:${screenId}:${window}`).digest('base64url').slice(0, 22);

export function doorToken(secret: string, screenId: number, window: number): string {
  return `d1.${screenId}.${window}.${mac(secret, screenId, window)}`;
}

/** When the code for this window stops being shown. */
export const windowEndsAt = (window: number, rotationSeconds: number) => new Date((window + 1) * rotationSeconds * 1000);

export type ParsedCode =
  | { kind: 'door'; screenId: number; window: number; mac: string }
  | { kind: 'printed'; token: string }
  | { kind: 'unknown' };

/** Reads a code, or the check-in link that carries it. */
export function parseCode(raw: string): ParsedCode {
  let value = raw.trim();
  if (/^https?:\/\//i.test(value)) {
    try {
      value = new URL(value).searchParams.get('c') ?? '';
    } catch {
      return { kind: 'unknown' };
    }
  }
  const door = /^d1\.(\d{1,9})\.(\d{1,12})\.([A-Za-z0-9_-]{22})$/.exec(value);
  if (door) return { kind: 'door', screenId: Number(door[1]), window: Number(door[2]), mac: door[3]! };
  const printed = /^p1\.([0-9a-f]{32})$/.exec(value);
  if (printed) return { kind: 'printed', token: printed[1]! };
  return { kind: 'unknown' };
}

/** Is this door code genuine, and for the current or previous window? */
export function checkDoorCode(
  secret: string,
  code: { screenId: number; window: number; mac: string },
  rotationSeconds: number,
  now: Date,
): 'ok' | 'expired' | 'forged' {
  const expected = Buffer.from(mac(secret, code.screenId, code.window));
  const given = Buffer.from(code.mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return 'forged';
  const current = windowOf(now, rotationSeconds);
  return code.window === current || code.window === current - 1 ? 'ok' : 'expired';
}

export const newPrintedToken = () => randomBytes(16).toString('hex');

/** A long random secret for a cookie or one-time link. Only its hash is stored. */
export const newSecret = () => randomBytes(32).toString('base64url');

export const hashSecret = (value: string) => createHash('sha256').update(value).digest('hex');

/** The link a code opens on a phone. */
export const checkInUrl = (appUrl: string, code: string) => `${appUrl.replace(/\/+$/, '')}/check-in?c=${encodeURIComponent(code)}`;
