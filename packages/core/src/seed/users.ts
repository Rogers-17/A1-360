import { randomUUID } from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import type { PrismaClient } from '../generated/prisma/client';

export type NewStaffAccount = {
  email: string;
  name: string;
  password: string;
  roleNames: string[];
  mustChangePassword?: boolean;
};

/**
 * Creates a staff account with a password the way Better Auth stores it
 * (a `credential` account row holding the scrypt hash). Does nothing and
 * returns false when the email already exists.
 */
export async function createStaffAccountIfMissing(
  db: PrismaClient,
  input: NewStaffAccount,
): Promise<boolean> {
  const email = input.email.trim().toLowerCase();
  const found = await db.user.findUnique({ where: { email } });
  if (found) return false;

  const roles = await db.role.findMany({ where: { name: { in: input.roleNames } } });
  if (roles.length !== input.roleNames.length) {
    throw new Error(`Unknown role in: ${input.roleNames.join(', ')}`);
  }

  const userId = randomUUID();
  const passwordHash = await hashPassword(input.password);
  await db.$transaction([
    db.user.create({ data: { id: userId, name: input.name.trim(), email, emailVerified: true } }),
    db.account.create({
      data: { id: randomUUID(), accountId: userId, providerId: 'credential', userId, password: passwordHash },
    }),
    db.userProfile.create({ data: { userId, mustChangePassword: input.mustChangePassword ?? true } }),
    db.userRole.createMany({ data: roles.map((role) => ({ userId, roleId: role.id })) }),
  ]);
  return true;
}
