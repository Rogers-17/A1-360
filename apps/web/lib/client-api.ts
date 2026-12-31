'use client';

export type FieldErrors = Record<string, string>;
export type PostResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; code: string; message: string; fields: FieldErrors; extra: Record<string, unknown> };

/** Send JSON to our own /api (same origin, cookie included). */
export async function sendJson<T>(method: 'POST' | 'PATCH' | 'PUT' | 'DELETE', path: string, body: unknown): Promise<PostResult<T>> {
  return send<T>(method, path, { 'content-type': 'application/json' }, JSON.stringify(body));
}

/** Upload a file as the raw request body (the API reads its type from the header). */
export const putFile = <T>(path: string, file: Blob) =>
  send<T>('PUT', path, { 'content-type': file.type || 'application/octet-stream' }, file);

/** Upload a file as the raw body of a POST; details go in the query string. */
export const postFile = <T>(path: string, file: Blob) =>
  send<T>('POST', path, { 'content-type': file.type || 'application/octet-stream' }, file);

async function send<T>(method: 'GET' | 'POST' | 'PATCH' | 'DELETE' | 'PUT', path: string, headers: Record<string, string>, body: BodyInit | null): Promise<PostResult<T>> {
  let response: Response;
  try {
    response = await fetch(path, {
      method,
      headers: { ...headers, accept: 'application/json' },
      body,
      credentials: 'same-origin',
    });
  } catch {
    return { ok: false, status: 0, code: 'network', message: 'No connection. Check the network and try again.', fields: {}, extra: {} };
  }
  const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (response.ok) return { ok: true, data: json as T };
  const error = (json.error ?? {}) as { code?: string; message?: string; fields?: FieldErrors };
  const extra = Object.fromEntries(Object.entries(json).filter(([key]) => key !== 'error'));
  if (response.status === 401 && (error.code === 'session_expired' || error.code === 'unauthorized')) {
    // Session ended while the page was open: back to sign-in. (A wrong password
    // on the sign-in form is 401 invalid_credentials and stays on the page.)
    window.location.assign(error.code === 'session_expired' ? '/sign-in?reason=expired' : '/sign-in');
  }
  return {
    ok: false,
    status: response.status,
    code: error.code ?? 'server_error',
    message: error.message ?? 'Something went wrong. Please try again.',
    fields: error.fields ?? {},
    extra,
  };
}

/** Read JSON from our own /api (same origin, cookie included). */
export async function getJson<T>(path: string): Promise<PostResult<T>> {
  return send<T>('GET', path, {}, null);
}

export const postJson = <T>(path: string, body: unknown) => sendJson<T>('POST', path, body);
export const patchJson = <T>(path: string, body: unknown) => sendJson<T>('PATCH', path, body);
export const putJson = <T>(path: string, body: unknown) => sendJson<T>('PUT', path, body);
export const deleteJson = <T>(path: string) => sendJson<T>('DELETE', path, {});
