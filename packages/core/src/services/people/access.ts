import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import { buildPermissionMap, type PermissionMap } from '../../auth/permissions';
import { isAdministrator, type Grant } from '../../auth/scope';
import { conflict, type Actor } from '../errors';

export type Db = PrismaClient | Prisma.TransactionClient;

/** Who is acting, with what they hold (for the grant and administrator rules). */
export type PeopleActor = Actor & { permissions: PermissionMap };

export const LAST_ADMIN = 'This is the last remaining administrator — it cannot be removed or demoted.';

/** Palm Nova's peer rule, with the verb for each action. */
export const peerAdminMessage = (name: string, verb: 'deactivated' | 'reset' | 'changed' | 'demoted' | 'closed') =>
  `${name} is an administrator, and an administrator's account cannot be ${verb} by another one. They can give up the role themselves, and the account can then be closed like any other.`;

/** A role "makes administrators" when it grants manage_roles for everyone. */
export const ADMIN_ROLE_WHERE = {
  permissions: { some: { scope: 'all', permission: { code: 'manage_roles' } } },
} satisfies Prisma.RoleWhereInput;

export async function grantsOfRoles(db: Db, roleIds: number[]): Promise<Grant[]> {
  if (roleIds.length === 0) return [];
  const rows = await db.rolePermission.findMany({
    where: { roleId: { in: roleIds } },
    select: { scope: true, permission: { select: { code: true } } },
  });
  return rows.map((r) => ({ code: r.permission.code as Grant['code'], scope: r.scope }));
}

export async function permissionMapForRoles(db: Db, roleIds: number[]): Promise<PermissionMap> {
  return buildPermissionMap(await grantsOfRoles(db, roleIds));
}

export async function roleIdsOf(db: Db, userId: string): Promise<number[]> {
  return (await db.userRole.findMany({ where: { userId }, select: { roleId: true } })).map((r) => r.roleId);
}

export async function permissionMapOf(db: Db, userId: string): Promise<PermissionMap> {
  return permissionMapForRoles(db, await roleIdsOf(db, userId));
}

/** Active accounts holding manage_roles for everyone, through any role. */
export async function activeAdministratorIds(db: Db): Promise<string[]> {
  const rows = await db.user.findMany({
    where: { profile: { isActive: true }, roles: { some: { role: ADMIN_ROLE_WHERE } } },
    select: { id: true },
  });
  return rows.map((r) => r.id);
}

export async function isUserAdministrator(db: Db, userId: string): Promise<boolean> {
  return isAdministrator(await permissionMapOf(db, userId));
}

/** Formats grants as sorted "code:scope" strings, for the audit log. */
export const grantList = (grants: ReadonlyArray<Grant>) => grants.map((g) => `${g.code}:${g.scope}`).sort();

/**
 * The account guards shared by deactivation and ending employment: not
 * yourself, not another administrator, never the last administrator.
 */
export async function checkCanClose(db: Db, actor: PeopleActor, user: { id: string; name: string }, verb: 'deactivated' | 'closed') {
  if (user.id === actor.userId) {
    throw conflict(verb === 'closed' ? 'You can’t end your own employment.' : 'You can’t deactivate your own account. Ask another administrator.');
  }
  if (isAdministrator(await permissionMapOf(db, user.id))) {
    throw conflict(peerAdminMessage(user.name, verb));
  }
}
