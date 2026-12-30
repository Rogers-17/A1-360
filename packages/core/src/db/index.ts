import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../generated/prisma/client';
import { poolConfigFromUrl } from './connection';

export { PrismaClient } from '../generated/prisma/client';
export type * from '../generated/prisma/client';
export { poolConfigFromUrl } from './connection';

export function createPrisma(databaseUrl: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaMariaDb(poolConfigFromUrl(databaseUrl)) });
}

// One client per process. Next.js and tsx reload modules in development, so
// the client is kept on globalThis to avoid opening a new pool each reload.
const holder = globalThis as unknown as { __a1Prisma?: PrismaClient };

export function prisma(): PrismaClient {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  holder.__a1Prisma ??= createPrisma(url);
  return holder.__a1Prisma;
}

/** Cheap "is the database up?" check for the health route. */
export async function databaseIsUp(client: PrismaClient = prisma()): Promise<boolean> {
  try {
    await client.$queryRaw`SELECT 1`;
    return true;
  } catch {
    return false;
  }
}
