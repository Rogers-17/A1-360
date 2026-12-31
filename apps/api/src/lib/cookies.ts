import type { CookieOptions, Request } from 'express';

/** One cookie from the request (no cookie-parser needed for the two we read). */
export function readCookie(req: Request, name: string): string | undefined {
  const header = req.get('cookie');
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

const YEAR_ISH = 400 * 24 * 60 * 60 * 1000;

/** A long-lived, httpOnly cookie limited to one API path. Secure whenever the site is https. */
export const longCookie = (appUrl: string, path: string): CookieOptions => ({
  httpOnly: true,
  secure: appUrl.startsWith('https://'),
  sameSite: 'lax',
  path,
  maxAge: YEAR_ISH,
});
