import type { z } from 'zod';
import { HttpError } from './http-error';

/** Parses a request body; a bad body becomes a 400 with per-field messages. */
export function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body ?? {});
  if (result.success) return result.data;
  const fields: Record<string, string> = {};
  for (const issue of result.error.issues) {
    const key = issue.path.join('.') || '_';
    fields[key] ??= issue.message;
  }
  throw new HttpError(400, 'invalid_input', 'Please check the highlighted fields.', fields);
}
