import type { PrismaClient } from '@a1/core/db';
import type { Env } from '@a1/core/env';
import type { Auth } from './auth';
import type { SendMail } from './lib/mail';

/** Everything a route needs, passed in so tests can swap parts out. */
export type AppDeps = {
  env: Env;
  db: PrismaClient;
  auth: Auth;
  sendMail: SendMail;
  now: () => Date;
};
