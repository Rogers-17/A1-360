import { z } from 'zod';

/**
 * Environment settings, validated once at boot. Errors name the missing or
 * invalid variable but never print its value.
 */
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().startsWith('mysql://', 'must start with mysql://'),
  // Public origin of the web app, e.g. https://360.a1lib.com. The API
  // trusts this origin and Better Auth builds links from it.
  APP_URL: z.url().default('http://localhost:3360'),
  API_PORT: z.coerce.number().int().positive().default(4360),
  // Which proxies may set X-Forwarded-For (Express 'trust proxy'). Used only
  // for the IP address shown in the audit log.
  TRUST_PROXY: z.string().default('loopback, linklocal, uniquelocal'),
  BETTER_AUTH_SECRET: z.string().min(32, 'must be at least 32 characters'),
  CRON_SECRET: z.string().min(24, 'must be at least 24 characters'),
  // Signs the door-screen check-in codes (P3). Changing it makes every code
  // on screen stop working until the screens fetch a new one (seconds).
  ATTENDANCE_QR_SECRET: z.string().min(32, 'must be at least 32 characters'),
  // Optional: without SMTP_HOST, mail is written to the console.
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  MAIL_FROM: z.string().default('A1 360 <no-reply@localhost>'),
  // Where uploaded files (staff photos) are kept. Production: an absolute path
  // OUTSIDE both app folders, so a new zip upload never removes them.
  UPLOADS_DIR: z.string().min(1).default('.uploads'),
});

export type Env = z.infer<typeof schema>;

export class EnvError extends Error {}

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    const lines = result.error.issues.map(
      (issue) => `  ${issue.path.join('.') || '(root)'}: ${issue.message}`,
    );
    throw new EnvError(`Environment is not set up correctly:\n${lines.join('\n')}`);
  }
  return result.data;
}

let cached: Env | undefined;

export function env(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}
