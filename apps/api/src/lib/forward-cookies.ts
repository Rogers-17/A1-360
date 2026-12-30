import type { Response as ExpressResponse } from 'express';

/** Copies Set-Cookie headers from a Better Auth response onto ours. */
export function forwardCookies(from: Response, to: ExpressResponse): void {
  for (const cookie of from.headers.getSetCookie()) to.append('Set-Cookie', cookie);
}
