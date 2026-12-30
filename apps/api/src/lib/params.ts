import type { Request } from 'express';
import type { z } from 'zod';
import type { PeopleActor } from '@a1/core/services';
import { HttpError, notFound } from './http-error';
import { requestMeta } from './request-meta';

/** `:id` as a positive integer; anything else is a 404, not a 500. */
export function idParam(req: Request, name = 'id'): number {
  const raw = req.params[name];
  const id = typeof raw === 'string' && /^\d{1,9}$/.test(raw) ? Number(raw) : 0;
  if (id < 1) throw notFound();
  return id;
}

/** A user id (UUID) from the path; anything else is a 404. */
export function userIdParam(req: Request, name = 'id'): string {
  const raw = req.params[name];
  if (typeof raw !== 'string' || !/^[0-9a-f-]{36}$/i.test(raw)) throw notFound();
  return raw;
}

/** Parses the query string; a bad value becomes a 400 naming the parameter. */
export function parseQuery<T extends z.ZodType>(schema: T, query: unknown): z.infer<T> {
  const result = schema.safeParse(query ?? {});
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) fields[issue.path.join('.') || '_'] ??= issue.message;
  throw new HttpError(400, 'invalid_input', 'Please check the search options.', fields);
}

/** Who is acting, with what they hold, for services that apply the grant and scope rules. */
export const actorOf = (req: Request): PeopleActor => ({
  userId: req.user!.id,
  permissions: req.user!.permissions,
  ...requestMeta(req),
});
