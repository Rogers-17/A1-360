import { describe, expect, it } from 'vitest';
import { parseEnv, EnvError } from '../src/env';
import { poolConfigFromUrl } from '../src/db/connection';

const good = {
  DATABASE_URL: 'mysql://user:p%40ss@127.0.0.1:3306/a1360_dev',
  BETTER_AUTH_SECRET: 'x'.repeat(32),
  CRON_SECRET: 'y'.repeat(24),
  ATTENDANCE_QR_SECRET: 'q'.repeat(32),
};

describe('env', () => {
  it('accepts a complete set and applies defaults', () => {
    const env = parseEnv(good);
    expect(env.APP_URL).toBe('http://localhost:3360');
    expect(env.API_PORT).toBe(4360);
  });

  it('names the bad variable without printing its value', () => {
    const secret = 'too-short-secret-value';
    try {
      parseEnv({ ...good, BETTER_AUTH_SECRET: secret });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(EnvError);
      expect((error as Error).message).toContain('BETTER_AUTH_SECRET');
      expect((error as Error).message).not.toContain(secret);
    }
  });
});

describe('DATABASE_URL → pool config', () => {
  it('decodes the password, keeps UTC and names the tables\' collation', () => {
    const config = poolConfigFromUrl(good.DATABASE_URL);
    expect(config).toMatchObject({ host: '127.0.0.1', port: 3306, user: 'user', password: 'p@ss', database: 'a1360_dev', timezone: 'Z', collation: 'UTF8MB4_UNICODE_CI' });
  });

  it('refuses a URL without a database or with the wrong scheme', () => {
    expect(() => poolConfigFromUrl('mysql://u:p@localhost:3306/')).toThrow();
    expect(() => poolConfigFromUrl('postgres://u:p@localhost/db')).toThrow();
  });
});
