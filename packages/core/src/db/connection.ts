import type { PrismaMariaDb } from '@prisma/adapter-mariadb';

// The driver's pool settings, taken from the adapter so the types always match
// the mariadb version Prisma ships with.
type PoolConfig = Extract<ConstructorParameters<typeof PrismaMariaDb>[0], { host?: string }>;

/**
 * Turns DATABASE_URL (mysql://user:password@host:3306/db) into a pool config
 * for the MariaDB driver, which Prisma 7 uses to talk to MySQL 8.
 * The password is URL-decoded and never logged.
 */
export function poolConfigFromUrl(databaseUrl: string): PoolConfig {
  const url = new URL(databaseUrl);
  if (url.protocol !== 'mysql:' && url.protocol !== 'mariadb:') {
    throw new Error('DATABASE_URL must start with mysql://');
  }
  const database = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!database) throw new Error('DATABASE_URL must name a database, e.g. mysql://…/a1360_dev');

  const ssl = url.searchParams.get('ssl') === 'true';
  return {
    host: url.hostname,
    port: url.port ? Number(url.port) : 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database,
    connectionLimit: Number(url.searchParams.get('connection_limit') ?? 5),
    // Fail fast when MySQL is down instead of hanging the request.
    connectTimeout: 5_000,
    acquireTimeout: 8_000,
    // MySQL 8 signs in with caching_sha2_password; without TLS the driver
    // must fetch the server's public key to send the password.
    allowPublicKeyRetrieval: !ssl,
    ssl: ssl || undefined,
    // Keep DATETIME values in UTC end to end.
    timezone: 'Z',
  };
}
