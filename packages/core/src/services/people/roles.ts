import { Prisma, type PrismaClient } from '../../generated/prisma/client';
import { audit, diffFields } from '../../audit';
import { PERMISSIONS, type PermissionCode } from '../../auth/registry';
import { missingGrants, type Grant } from '../../auth/scope';
import type { RoleInput } from '../../people/schemas';
import { conflict, invalid, notFound } from '../errors';
import { activeAdministratorIds, grantList, LAST_ADMIN, type PeopleActor } from './access';

export type RoleSummary = {
  id: number;
  name: string;
  description: string;
  isSystem: boolean;
  isProtected: boolean;
  people: number;
  grantCount: number;
};
export type RoleDetail = RoleSummary & { grants: Grant[] };
export type PermissionGroup = { module: string; label: string; permissions: { code: PermissionCode; description: string }[] };

/** The role that must always keep manage_roles for everyone (found by key, never by name). */
export const ADMIN_ROLE_KEY = 'admin';

const MODULE_LABELS: Record<string, string> = {
  settings: 'Settings',
  dashboard: 'Dashboard',
  crm: 'Customers and tickets',
  projects: 'Projects',
  fieldjobs: 'Field jobs',
  approvals: 'Approvals',
  finance: 'Finance',
  hr: 'Human resources',
  reports: 'Reports',
};

export function permissionGroups(): PermissionGroup[] {
  const groups = new Map<string, PermissionGroup>();
  for (const p of PERMISSIONS) {
    const group = groups.get(p.module) ?? { module: p.module, label: MODULE_LABELS[p.module] ?? p.module, permissions: [] };
    group.permissions.push({ code: p.code, description: p.description });
    groups.set(p.module, group);
  }
  return [...groups.values()];
}

const summarySelect = {
  id: true,
  name: true,
  description: true,
  isSystem: true,
  key: true,
  _count: { select: { permissions: true, users: { where: { user: { profile: { isActive: true } } } } } },
} satisfies Prisma.RoleSelect;

type SummaryData = Prisma.RoleGetPayload<{ select: typeof summarySelect }>;

const toSummary = (r: SummaryData): RoleSummary => ({
  id: r.id,
  name: r.name,
  description: r.description,
  isSystem: r.isSystem,
  isProtected: r.key === ADMIN_ROLE_KEY,
  people: r._count.users,
  grantCount: r._count.permissions,
});

export async function listRoles(db: PrismaClient): Promise<RoleSummary[]> {
  return (await db.role.findMany({ select: summarySelect, orderBy: { name: 'asc' } })).map(toSummary);
}

async function grantsOf(db: PrismaClient | Prisma.TransactionClient, roleId: number): Promise<Grant[]> {
  const rows = await db.rolePermission.findMany({ where: { roleId }, select: { scope: true, permission: { select: { code: true } } } });
  return rows.map((r) => ({ code: r.permission.code as PermissionCode, scope: r.scope }));
}

export async function getRole(db: PrismaClient, id: number): Promise<RoleDetail> {
  const r = await db.role.findUnique({ where: { id }, select: summarySelect });
  if (!r) throw notFound('That role does not exist.');
  return { ...toSummary(r), grants: await grantsOf(db, id) };
}

/** Grants that are new or wider than before: only these need the actor to hold them. */
const addedGrants = (before: Grant[], after: Grant[]) =>
  after.filter((g) => !before.some((b) => b.code === g.code && b.scope === g.scope));

function checkGrantable(actor: PeopleActor, grants: Grant[]) {
  const missing = missingGrants(actor.permissions, grants);
  if (missing.length > 0) {
    const first = missing[0]!;
    const what = first.scope === 'all' ? `'${first.code}'` : `'${first.code}' (${first.scope === 'team' ? 'own team' : 'own projects'})`;
    throw invalid({ grants: `You cannot grant ${what} because you do not hold it yourself.` });
  }
}

async function permissionIds(db: PrismaClient | Prisma.TransactionClient): Promise<Map<string, number>> {
  return new Map((await db.permission.findMany({ select: { id: true, code: true } })).map((p) => [p.code, p.id]));
}

const nameTakenMessage = (name: string) => `A role named '${name}' already exists.`;
const isDuplicate = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

export async function createRole(db: PrismaClient, actor: PeopleActor, input: RoleInput): Promise<RoleDetail> {
  checkGrantable(actor, input.grants);
  if (await db.role.findUnique({ where: { name: input.name }, select: { id: true } })) throw invalid({ name: nameTakenMessage(input.name) });
  let id: number;
  try {
    id = await db.$transaction(async (tx) => {
      const ids = await permissionIds(tx);
      const role = await tx.role.create({ data: { name: input.name, description: input.description }, select: { id: true } });
      if (input.grants.length > 0) {
        await tx.rolePermission.createMany({
          data: input.grants.map((g) => ({ roleId: role.id, permissionId: ids.get(g.code)!, scope: g.scope })),
        });
      }
      return role.id;
    });
  } catch (error) {
    if (isDuplicate(error)) throw invalid({ name: nameTakenMessage(input.name) });
    throw error;
  }
  await audit(db, {
    actorId: actor.userId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    action: 'role.created',
    targetType: 'role',
    targetId: String(id),
    summary: `Created the ${input.name} role`,
    details: { after: { name: input.name, grants: grantList(input.grants) } },
  });
  return getRole(db, id);
}

/**
 * Rename and regrant in ONE transaction (Palm Nova saved the rename first, so
 * a refused grant change left the rename behind). The Admin role keeps
 * manage_roles for everyone, and no change may leave zero administrators.
 */
export async function updateRole(db: PrismaClient, actor: PeopleActor, id: number, input: RoleInput): Promise<RoleDetail> {
  const current = await db.role.findUnique({ where: { id }, select: { id: true, name: true, description: true, key: true } });
  if (!current) throw notFound('That role does not exist.');
  const before = await grantsOf(db, id);
  checkGrantable(actor, addedGrants(before, input.grants));

  const keepsAdmin = input.grants.some((g) => g.code === 'manage_roles' && g.scope === 'all');
  if (current.key === ADMIN_ROLE_KEY && !keepsAdmin) {
    throw invalid({ grants: 'The Admin role cannot have its role-management permission removed.' });
  }
  const other = await db.role.findUnique({ where: { name: input.name }, select: { id: true } });
  if (other && other.id !== id) throw invalid({ name: nameTakenMessage(input.name) });

  const wasAdminRole = before.some((g) => g.code === 'manage_roles' && g.scope === 'all');
  try {
    await db.$transaction(async (tx) => {
      const ids = await permissionIds(tx);
      await tx.role.update({ where: { id }, data: { name: input.name, description: input.description } });
      await tx.rolePermission.deleteMany({ where: { roleId: id } });
      if (input.grants.length > 0) {
        await tx.rolePermission.createMany({
          data: input.grants.map((g) => ({ roleId: id, permissionId: ids.get(g.code)!, scope: g.scope })),
        });
      }
      if (wasAdminRole && !keepsAdmin && (await activeAdministratorIds(tx)).length === 0) throw conflict(LAST_ADMIN);
    });
  } catch (error) {
    if (isDuplicate(error)) throw invalid({ name: nameTakenMessage(input.name) });
    throw error;
  }

  const meta = { actorId: actor.userId, ipAddress: actor.ipAddress, userAgent: actor.userAgent };
  const diff = diffFields({ name: current.name, description: current.description }, { name: input.name, description: input.description });
  if (diff.changed.length > 0) {
    await audit(db, { ...meta, action: 'role.updated', targetType: 'role', targetId: String(id), summary: `Changed the ${input.name} role`, details: { before: diff.before, after: diff.after } });
  }
  const b = grantList(before);
  const a = grantList(input.grants);
  if (b.join() !== a.join()) {
    await audit(db, {
      ...meta,
      action: 'role.permissions_changed',
      targetType: 'role',
      targetId: String(id),
      summary: `Changed what the ${input.name} role can do`,
      details: { before: { grants: b }, after: { grants: a } },
    });
  }
  return getRole(db, id);
}

/** Role ids the actor may hand out (they hold every grant at the same or wider scope). */
export async function assignableRoleIds(db: PrismaClient, actor: PeopleActor): Promise<number[]> {
  const roles = await db.role.findMany({ select: { id: true } });
  const out: number[] = [];
  for (const r of roles) if (missingGrants(actor.permissions, await grantsOf(db, r.id)).length === 0) out.push(r.id);
  return out;
}


