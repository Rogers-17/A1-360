import 'server-only';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { cache } from 'react';
import type { CurrentUser } from '@a1/core/services';

const API_URL = process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:4360';

export type ApiError = { error: { code: string; message: string; fields?: Record<string, string> } };

/**
 * GET from the API as the signed-in user (their cookie is forwarded).
 * 401 → sign-in page, 403 must_change_password → change-password page.
 * Other errors are returned so the page can show them.
 */
export async function apiGet<T>(path: string): Promise<{ ok: true; data: T } | { ok: false; status: number; body: ApiError }> {
  const cookieHeader = (await cookies()).toString();
  const forwardedFor = (await headers()).get('x-forwarded-for');
  const response = await fetch(`${API_URL}${path}`, {
    headers: { cookie: cookieHeader, accept: 'application/json', ...(forwardedFor ? { 'x-forwarded-for': forwardedFor } : {}) },
    cache: 'no-store',
  });
  if (response.ok) return { ok: true, data: (await response.json()) as T };

  const body = (await response.json().catch(() => ({ error: { code: 'server_error', message: 'Something went wrong.' } }))) as ApiError;
  if (response.status === 401) {
    redirect(body.error.code === 'session_expired' ? '/sign-in?reason=expired' : '/sign-in');
  }
  if (response.status === 403 && body.error.code === 'must_change_password') redirect('/change-password');
  return { ok: false, status: response.status, body };
}

/** The signed-in user; redirects when there is none. Fetched once per request (layouts and pages share it). */
export const getMe = cache(async (): Promise<CurrentUser> => {
  const result = await apiGet<{ user: CurrentUser }>('/api/v1/me');
  if (!result.ok) throw new Error(result.body.error.message);
  return result.data.user;
});
