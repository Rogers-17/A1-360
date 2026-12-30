import { randomUUID } from 'node:crypto';
import { hashPassword } from 'better-auth/crypto';
import { Prisma, type PrismaClient } from '../../generated/prisma/client';
import { audit, diffFields } from '../../audit';
import { isAdministrator, missingGrants } from '../../auth/scope';
import { generateTemporaryPassword } from '../../people/rules';
import type { AccountCreate, AccountUpdate } from '../../people/schemas';
import { conflict, invalid, notFound } from '../errors';
import {
  activeAdministratorIds,
  checkCanClose,
  grantsOfRoles,
  LAST_ADMIN,
  peerAdminMessage,
  permissionMapForRoles,
  permissionMapOf,
  roleIdsOf,
  type Db,
  type PeopleActor,
} from './access';
import { checkEmployeeLinks, toDate } from './employees';

export type UserRow = {
  id: string;
  name: string;
  email: string;
  roles: string[];
  staffId: string | null;
  isActive: boolean;
  lastSignInAt: string | null;
};

export type UserDetail = UserRow & {
  roleIds: number[];
  isAdministrator: boolean;
  isSelf: boolean;
  mustChangePassword: boolean;
  createdAt: string;
  employeeId: number | null;
};

export type NewAccount = {
  userId: string;
  name: string;
  email: string;
  roleNames: string[];
  staffId: string | null;
  employeeId: number | null;
  /** Shown once to the person who created the account. Never stored, logged or emailed. */
  temporaryPassword: string;
};

const ACCOUNT_EXISTS = 'An account already uses this email address.';
const STAFF_ID_TAKEN = 'That staff ID already belongs to somebody.';

/** Which unique column a duplicate-key error hit (MySQL names the index). */
function duplicateOf(error: unknown): 'email' | 'staffId' | 'name' | null {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') return null;
  const text = JSON.stringify(error.meta ?? {}) + error.message;
  if (/email/i.test(text)) return 'email';
  if (/staff/i.test(text)) return 'staffId';
  if (/name/i.test(text)) return 'name';
  return null;
}

export async function listUsers(
  db: PrismaClient,
  query: { q: string; status: 'active' | 'inactive' | 'all'; page: number; pageSize: number },
): Promise<{ rows: UserRow[]; total: number; page: number; pageSize: number }> {
  const where: Prisma.UserWhereInput = {
    profile: query.status === 'all' ? { isNot: null } : { isActive: query.status === 'active' },
    ...(query.q ? { OR: [{ name: { contains: query.q } }, { email: { contains: query.q } }] } : {}),
  };
  const [total, users] = await Promise.all([
    db.user.count({ where }),
    db.user.findMany({
      where,
      orderBy: { name: 'asc' },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
      select: {
        id: true,
        name: true,
        email: true,
        profile: { select: { isActive: true, lastSignInAt: true } },
        roles: { select: { role: { select: { name: true } } } },
        employee: { select: { staffId: true } },
      },
    }),
  ]);
  return {
    total,
    page: query.page,
    pageSize: query.pageSize,
    rows: users.map((u) => ({
      id: u.id,
      name: u.name,
      email: u.email,
      roles: u.roles.map((r) => r.role.name).sort(),
      staffId: u.employee?.staffId ?? null,
      isActive: u.profile?.isActive ?? false,
      lastSignInAt: u.profile?.lastSignInAt?.toISOString() ?? null,
    })),
  };
}

export async function getUser(db: PrismaClient, actor: PeopleActor, userId: string): Promise<UserDetail> {
  const u = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      createdAt: true,
      profile: { select: { isActive: true, lastSignInAt: true, mustChangePassword: true } },
      roles: { select: { role: { select: { id: true, name: true } } } },
      employee: { select: { id: true, staffId: true } },
    },
  });
  if (!u || !u.profile) throw notFound('That account does not exist.');
  const roleIds = u.roles.map((r) => r.role.id);
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    roles: u.roles.map((r) => r.role.name).sort(),
    roleIds,
    staffId: u.employee?.staffId ?? null,
    employeeId: u.employee?.id ?? null,
    isActive: u.profile.isActive,
    lastSignInAt: u.profile.lastSignInAt?.toISOString() ?? null,
    mustChangePassword: u.profile.mustChangePassword,
    createdAt: u.createdAt.toISOString(),
    isAdministrator: isAdministrator(await permissionMapForRoles(db, roleIds)),
    isSelf: u.id === actor.userId,
  };
}

/** Refuses roles that hold anything the actor couldn't grant themselves. */
async function checkAssignable(db: Db, actor: PeopleActor, roleIds: number[]): Promise<void> {
  if (roleIds.length === 0) return;
  const roles = await db.role.findMany({ where: { id: { in: roleIds } }, select: { id: true, name: true } });
  if (roles.length !== roleIds.length) throw invalid({ roleIds: 'Pick roles from the list.' });
  for (const role of roles) {
    if (missingGrants(actor.permissions, await grantsOfRoles(db, [role.id])).length > 0) {
      throw invalid({ roleIds: `You cannot assign '${role.name}' because it holds permissions you do not hold yourself.` });
    }
  }
}

/**
 * Creates an account, optionally with its staff-register record, in one
 * transaction: Settings → Users and HR onboarding both come here, so the
 * records are identical. Returns the temporary password once.
 */
export async function createAccount(db: PrismaClient, actor: PeopleActor, input: AccountCreate): Promise<NewAccount> {
  await checkAssignable(db, actor, input.roleIds);
  if (await db.user.findUnique({ where: { email: input.email }, select: { id: true } })) {
    throw invalid({ email: ACCOUNT_EXISTS });
  }
  if (input.employee) {
    if (await db.employee.findUnique({ where: { staffId: input.employee.staffId }, select: { id: true } })) {
      throw invalid({ 'employee.staffId': STAFF_ID_TAKEN });
    }
    await checkEmployeeLinks(db, null, input.employee, null, 'employee.');
  }

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  const userId = randomUUID();
  let employeeId: number | null = null;

  try {
    await db.$transaction(async (tx) => {
      await tx.user.create({ data: { id: userId, name: input.name, email: input.email, emailVerified: true } });
      await tx.account.create({
        data: { id: randomUUID(), accountId: userId, providerId: 'credential', userId, password: passwordHash },
      });
      await tx.userProfile.create({ data: { userId, mustChangePassword: true } });
      await tx.userRole.createMany({ data: input.roleIds.map((roleId) => ({ userId, roleId })) });
      if (input.employee) {
        const e = input.employee;
        const created = await tx.employee.create({
          data: {
            userId,
            staffId: e.staffId,
            jobTitle: e.jobTitle,
            departmentId: e.departmentId,
            phone: e.phone,
            supervisorId: e.supervisorId,
            startDate: toDate(e.startDate),
          },
          select: { id: true },
        });
        employeeId = created.id;
      }
    });
  } catch (error) {
    const dup = duplicateOf(error);
    if (dup === 'email') throw invalid({ email: ACCOUNT_EXISTS });
    if (dup === 'staffId') throw invalid({ 'employee.staffId': STAFF_ID_TAKEN });
    throw error;
  }

  const roleNames = (await db.role.findMany({ where: { id: { in: input.roleIds } }, select: { name: true } }))
    .map((r) => r.name)
    .sort();
  const meta = { actorId: actor.userId, ipAddress: actor.ipAddress, userAgent: actor.userAgent };
  await audit(db, {
    ...meta,
    action: 'user.created',
    targetType: 'user',
    targetId: userId,
    summary: `Created the account for ${input.name}`,
    details: { after: { name: input.name, email: input.email, roles: roleNames } },
  });
  for (const name of roleNames) {
    await audit(db, { ...meta, action: 'role.granted', targetType: 'user', targetId: userId, summary: `Gave ${input.name} the ${name} role` });
  }
  if (input.employee && employeeId) {
    await audit(db, {
      ...meta,
      action: 'employee.onboarded',
      targetType: 'employee',
      targetId: String(employeeId),
      summary: `Added ${input.name} to the staff register as ${input.employee.staffId}`,
      details: { after: { staffId: input.employee.staffId, email: input.email, roles: roleNames } },
    });
  }
  return {
    userId,
    name: input.name,
    email: input.email,
    roleNames,
    staffId: input.employee?.staffId ?? null,
    employeeId,
    temporaryPassword,
  };
}

/** Name, email and roles. The admin rules apply to email and to losing administrator rights. */
export async function updateAccount(db: PrismaClient, actor: PeopleActor, userId: string, input: AccountUpdate): Promise<void> {
  const target = await db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, email: true } });
  if (!target) throw notFound('That account does not exist.');
  const currentRoleIds = await roleIdsOf(db, userId);
  const wasAdmin = isAdministrator(await permissionMapForRoles(db, currentRoleIds));
  const willBeAdmin = isAdministrator(await permissionMapForRoles(db, input.roleIds));
  const isSelf = actor.userId === userId;

  if (input.email !== target.email) {
    if (wasAdmin && !isSelf) throw conflict(peerAdminMessage(target.name, 'changed'));
    const other = await db.user.findUnique({ where: { email: input.email }, select: { id: true } });
    if (other && other.id !== userId) throw invalid({ email: ACCOUNT_EXISTS });
  }
  const added = input.roleIds.filter((id) => !currentRoleIds.includes(id));
  const removed = currentRoleIds.filter((id) => !input.roleIds.includes(id));
  await checkAssignable(db, actor, added);
  if (wasAdmin && !willBeAdmin) {
    if (!isSelf) throw conflict(peerAdminMessage(target.name, 'demoted'));
    const admins = await activeAdministratorIds(db);
    if (admins.filter((id) => id !== userId).length === 0) throw conflict(LAST_ADMIN);
  }

  try {
    await db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { name: input.name, email: input.email } });
      if (removed.length > 0) await tx.userRole.deleteMany({ where: { userId, roleId: { in: removed } } });
      if (added.length > 0) await tx.userRole.createMany({ data: added.map((roleId) => ({ userId, roleId })) });
      // Re-check inside the transaction: someone may have removed another admin meanwhile.
      if (wasAdmin && !willBeAdmin && (await activeAdministratorIds(tx)).length === 0) throw conflict(LAST_ADMIN);
    });
  } catch (error) {
    if (duplicateOf(error) === 'email') throw invalid({ email: ACCOUNT_EXISTS });
    throw error;
  }

  const meta = { actorId: actor.userId, ipAddress: actor.ipAddress, userAgent: actor.userAgent };
  const diff = diffFields({ name: target.name, email: target.email }, { name: input.name, email: input.email });
  if (diff.changed.length > 0) {
    await audit(db, {
      ...meta,
      action: 'user.updated',
      targetType: 'user',
      targetId: userId,
      summary: `Changed the account details of ${input.name}`,
      details: { before: diff.before, after: diff.after },
    });
  }
  const names = new Map(
    (await db.role.findMany({ where: { id: { in: [...added, ...removed] } }, select: { id: true, name: true } })).map((r) => [r.id, r.name]),
  );
  for (const id of added) {
    await audit(db, { ...meta, action: 'role.granted', targetType: 'user', targetId: userId, summary: `Gave ${input.name} the ${names.get(id)} role` });
  }
  for (const id of removed) {
    await audit(db, { ...meta, action: 'role.revoked', targetType: 'user', targetId: userId, summary: `Took the ${names.get(id)} role from ${input.name}` });
  }
}

export async function deactivateUser(db: PrismaClient, actor: PeopleActor, userId: string, reason: string): Promise<void> {
  const target = await db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, profile: { select: { isActive: true } } } });
  if (!target?.profile) throw notFound('That account does not exist.');
  if (!target.profile.isActive) throw conflict('This account is already deactivated.');
  await checkCanClose(db, actor, target, 'deactivated');
  await db.$transaction(async (tx) => {
    await tx.userProfile.update({ where: { userId }, data: { isActive: false } });
    await tx.session.deleteMany({ where: { userId } });
  });
  await audit(db, {
    actorId: actor.userId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    action: 'user.deactivated',
    targetType: 'user',
    targetId: userId,
    summary: `Deactivated the account of ${target.name}; signed out everywhere`,
    details: { reason },
  });
}

/** Sets a new password the way Better Auth stores it, and ends every session. */
async function setTemporaryPassword(tx: Db, userId: string, passwordHash: string): Promise<void> {
  const credential = await tx.account.findFirst({ where: { userId, providerId: 'credential' }, select: { id: true } });
  if (credential) await tx.account.update({ where: { id: credential.id }, data: { password: passwordHash } });
  else await tx.account.create({ data: { id: randomUUID(), accountId: userId, providerId: 'credential', userId, password: passwordHash } });
  await tx.userProfile.update({ where: { userId }, data: { mustChangePassword: true, failedSignIns: 0, lockedUntil: null } });
  await tx.session.deleteMany({ where: { userId } });
}

/** Refuses when the account holds anything the actor couldn't grant themselves. */
async function checkCovers(db: Db, actor: PeopleActor, userId: string): Promise<void> {
  const missing = missingGrants(actor.permissions, await grantsOfRoles(db, await roleIdsOf(db, userId)));
  if (missing.length > 0) {
    const codes = [...new Set(missing.map((g) => g.code))].sort().join(', ');
    throw conflict(`You cannot reset this password: the account holds permissions you do not hold yourself (${codes}).`);
  }
}

export async function issueTemporaryPassword(db: PrismaClient, actor: PeopleActor, userId: string, reason: string): Promise<string> {
  const target = await db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, profile: { select: { isActive: true } } } });
  if (!target?.profile) throw notFound('That account does not exist.');
  if (userId === actor.userId) throw conflict('Change your own password from My profile, where it asks for your current one.');
  if (!target.profile.isActive) throw conflict('This account is deactivated. Reactivate it first.');
  if (isAdministrator(await permissionMapOf(db, userId))) throw conflict(peerAdminMessage(target.name, 'reset'));
  await checkCovers(db, actor, userId);

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  await db.$transaction((tx) => setTemporaryPassword(tx, userId, passwordHash));
  await audit(db, {
    actorId: actor.userId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    action: 'user.temporary_password_issued',
    targetType: 'user',
    targetId: userId,
    summary: `Issued a temporary password to ${target.name}; signed out everywhere`,
    details: { reason, after: { mustChangePassword: true, lockReleased: true } },
  });
  return temporaryPassword;
}

/** Reopens a deactivated account with a new temporary password. */
export async function reactivateUser(db: PrismaClient, actor: PeopleActor, userId: string, reason: string): Promise<string> {
  const target = await db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, profile: { select: { isActive: true } } } });
  if (!target?.profile) throw notFound('That account does not exist.');
  if (target.profile.isActive) throw conflict('This account is already active.');
  await checkCovers(db, actor, userId);

  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  await db.$transaction(async (tx) => {
    await tx.userProfile.update({ where: { userId }, data: { isActive: true } });
    await setTemporaryPassword(tx, userId, passwordHash);
  });
  await audit(db, {
    actorId: actor.userId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    action: 'user.reactivated',
    targetType: 'user',
    targetId: userId,
    summary: `Reactivated the account of ${target.name} with a temporary password`,
    details: { reason },
  });
  return temporaryPassword;
}
