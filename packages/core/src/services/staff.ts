import type { PrismaClient } from '../generated/prisma/client';
import { buildPermissionMap, type PermissionMap } from '../auth/permissions';
import { homeKindFor, type HomeKind } from '../auth/home';
import { navigationFor, type ResolvedNavModule } from '../auth/navigation';

export type CurrentUser = {
  id: string;
  name: string;
  email: string;
  title: string | null;
  /** When the profile photo last changed (also its cache key); null when there is none. */
  photoUpdatedAt: string | null;
  isActive: boolean;
  mustChangePassword: boolean;
  roles: string[];
  permissions: PermissionMap;
  home: HomeKind;
  navigation: ResolvedNavModule[];
};

/** Loads what every request needs about the signed-in user, in two queries. */
export async function loadCurrentUser(db: PrismaClient, userId: string): Promise<CurrentUser | null> {
  const user = await db.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      profile: { select: { isActive: true, mustChangePassword: true, title: true } },
      employee: { select: { jobTitle: true } },
      personalProfile: { select: { photoKey: true, photoUpdatedAt: true } },
      roles: { select: { role: { select: { id: true, name: true } } } },
    },
  });
  if (!user) return null;

  const roleIds = user.roles.map((r) => r.role.id);
  const grants =
    roleIds.length === 0
      ? []
      : await db.rolePermission.findMany({
          where: { roleId: { in: roleIds } },
          select: { scope: true, permission: { select: { code: true } } },
        });
  const permissions = buildPermissionMap(grants.map((g) => ({ code: g.permission.code, scope: g.scope })));

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    title: user.employee?.jobTitle || user.profile?.title || null,
    photoUpdatedAt: user.personalProfile?.photoKey ? (user.personalProfile.photoUpdatedAt?.toISOString() ?? null) : null,
    // No profile row means the account was not made through A1 360: treat it
    // as inactive rather than guess.
    isActive: user.profile?.isActive ?? false,
    mustChangePassword: user.profile?.mustChangePassword ?? true,
    roles: user.roles.map((r) => r.role.name).sort(),
    permissions,
    home: homeKindFor(permissions),
    navigation: navigationFor(permissions),
  };
}
