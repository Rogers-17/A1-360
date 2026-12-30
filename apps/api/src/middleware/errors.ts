import type { ErrorRequestHandler, RequestHandler } from 'express';
import { RuleError } from '@a1/core/services';
import { HttpError, notFound } from '../lib/http-error';

export const notFoundHandler: RequestHandler = (_req, _res, next) => next(notFound());

/** Turns any error into the REST error shape. Internal details stay in the log. */
export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  if (error instanceof HttpError) {
    res.status(error.status).json(error.toBody());
    return;
  }
  // A business rule in @a1/core said no.
  if (error instanceof RuleError) {
    res.status(error.status).json(new HttpError(error.status, error.code, error.message, error.fields).toBody());
    return;
  }
  // A body over the parser's limit (JSON 100 kB, photos 8 MB).
  if (error && typeof error === 'object' && 'type' in error && error.type === 'entity.too.large') {
    res.status(413).json({ error: { code: 'too_large', message: 'That is too large to upload. Photos can be up to 8 MB.' } });
    return;
  }
  // Malformed JSON from express.json()
  if (error && typeof error === 'object' && 'type' in error && error.type === 'entity.parse.failed') {
    res.status(400).json({ error: { code: 'invalid_json', message: 'The request body is not valid JSON.' } });
    return;
  }
  console.error('[api] %s %s failed:', req.method, req.path, error instanceof Error ? error.stack : error);
  res.status(500).json({ error: { code: 'server_error', message: 'Something went wrong. Please try again.' } });
};
