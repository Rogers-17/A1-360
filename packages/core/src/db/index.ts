import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../generated/prisma/client';
import { poolConfigFromUrl } from './connection';

export { PrismaClient } from '../generated/prisma/client';
export type * from '../generated/prisma/client';
export { poolConfigFromUrl } from './connection';

// Text protocol: values are sent inside the SQL text, like the rest of it.
// Prisma writes searches as LIKE CONCAT(?, '%'); sent as a separate (binary)
// parameter, the value took a different collation from '%' on Hostinger's
// server and every search failed with "Illegal mix of collations".
export function createPrisma(databaseUrl: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaMariaDb(poolConfigFromUrl(databaseUrl), { useTextProtocol: true }) });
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
