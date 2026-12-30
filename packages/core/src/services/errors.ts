/**
 * A business rule said no. The API turns it into the standard error shape
 * with this status; `fields` carries one message per form field.
 */
export class RuleError extends Error {
  constructor(
    readonly status: 400 | 403 | 404 | 409 | 413,
    readonly code: string,
    message: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message);
  }
}

export const invalid = (fields: Record<string, string>, message = 'Please check the highlighted fields.') =>
  new RuleError(400, 'invalid_input', message, fields);

export const notFound = (message = 'Not found.') => new RuleError(404, 'not_found', message);

export const conflict = (message: string) => new RuleError(409, 'conflict', message);

/** Who is making a change, for the audit log. */
export type Actor = { userId: string; ipAddress?: string | null; userAgent?: string | null };
