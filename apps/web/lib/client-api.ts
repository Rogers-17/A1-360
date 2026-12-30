'use client';

export type FieldErrors = Record<string, string>;
export type PostResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code: string; message: string; fields: FieldErrors; extra: Record<string, unknown> };

/** POST JSON to our own /api (same origin, cookie included). */
export async function postJson<T>(path: string, body: unknown): Promise<PostResult<T>> {
  let response: Response;
  try {
    response = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify(body),
      credentials: 'same-origin',
    });
  } catch {
    return { ok: false, status: 0, code: 'network', message: 'No connection. Check the network and try again.', fields: {}, extra: {} };
  }
  const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (response.ok) return { ok: true, data: json as T };
  const error = (json.error ?? {}) as { code?: string; message?: string; fields?: FieldErrors };
  const extra = Object.fromEntries(Object.entries(json).filter(([key]) => key !== 'error'));
  return {
    ok: false,
    status: response.status,
    code: error.code ?? 'server_error',
    message: error.message ?? 'Something went wrong. Please try again.',
    fields: error.fields ?? {},
    extra,
  };
}
