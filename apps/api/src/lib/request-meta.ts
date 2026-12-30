import type { Request } from 'express';

/** IP and user agent for the audit log, clipped to the column sizes. */
export function requestMeta(req: Request): { ipAddress: string | null; userAgent: string | null } {
  return {
    ipAddress: (req.ip ?? null)?.slice(0, 64) ?? null,
    userAgent: req.get('user-agent')?.slice(0, 500) ?? null,
  };
}

/** Express headers → Fetch headers, for Better Auth's server API. */
export function toFetchHeaders(req: Request): Headers {
  const headers = new Headers();
  for (const [key, value] of Object.entries(req.headers)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) for (const v of value) headers.append(key, v);
    else headers.set(key, value);
  }
  return headers;
}
