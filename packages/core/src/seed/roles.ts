import type { PrismaClient } from '../generated/prisma/client';
import { PERMISSIONS, ROLE_FLOORS, ROLE_GRANTS, type Scope } from '../auth/registry';

export const ROLE_DESCRIPTIONS: Record<string, string> = {
  Admin: 'Runs the system: users, roles and settings',
  Executive: 'CEO and directors: the whole business at a glance',
  Finance: 'Quotations, invoices, payments and expenses',
  HR: 'Staff records, attendance and leave',
  Receptionist: 'Front desk: customers and new tickets',
  Supervisor: 'Leads a team in the field',
  'Project Manager': 'Runs projects, crews and costs',
  Technician: 'Field work: jobs, check-ins and assessments',
  Employee: 'Every staff member: clock in, leave, own jobs',
};

/**
 * Fixed keys of the system roles. The seeder finds a role by its key, so an
 * Admin may rename a role without the next deploy creating a second one.
 * `admin` is also the role that must keep manage_roles (see services/people/roles).
 */
export const ROLE_KEYS: Record<string, string> = {
  Admin: 'admin',
  Executive: 'executive',
  Finance: 'finance',
  HR: 'hr',
  Receptionist: 'receptionist',
  Supervisor: 'supervisor',
  'Project Manager': 'project_manager',
  Technician: 'technician',
  Employee: 'employee',
};

export type SeedReport = {
  permissionsCreated: number;
  permissionsUpdated: number;
  rolesCreated: string[];
  floorGrantsAdded: number;
};

/**
 * Permissions and the 9 system roles, after Palm Nova's seed_permissions.
 * Safe to run on every deploy:
 *  - permissions are upserted from the registry;
 *  - a missing system role is created with its full grant list;
 *  - an existing role's grants are left alone (Admins may have edited them),
 *    except that its floor is re-asserted. A floor only adds what is missing
 *    and never changes the scope of a grant the role already holds.
 */
export async function seedPermissionsAndRoles(db: PrismaClient): Promise<SeedReport> {
  const report: SeedReport = {
    permissionsCreated: 0,
    permissionsUpdated: 0,
    rolesCreated: [],
    floorGrantsAdded: 0,
  };

  const existing = new Map(
    (await db.permission.findMany()).map((p) => [p.code, p] as const),
  );
  for (const p of PERMISSIONS) {
    const current = existing.get(p.code);
    if (!current) {
      await db.permission.create({ data: { code: p.code, module: p.module, description: p.description } });
      report.permissionsCreated++;
    } else if (current.module !== p.module || current.description !== p.description) {
      await db.permission.update({
        where: { id: current.id },
        data: { module: p.module, description: p.description },
      });
      report.permissionsUpdated++;
    }
  }

  const permissionIds = new Map(
    (await db.permission.findMany({ select: { id: true, code: true } })).map((p) => [p.code, p.id] as const),
  );

  for (const [name, grants] of Object.entries(ROLE_GRANTS)) {
    const key = ROLE_KEYS[name]!;
    let role = await db.role.findUnique({ where: { key } });
    if (!role) {
      // Before P2 roles had no key: adopt the existing role of that name once.
      const unkeyed = await db.role.findFirst({ where: { name, key: null } });
      if (unkeyed) role = await db.role.update({ where: { id: unkeyed.id }, data: { key } });
    }
    if (!role) {
      role = await db.role.create({
        data: { name, key, description: ROLE_DESCRIPTIONS[name] ?? '', isSystem: true },
      });
      await db.rolePermission.createMany({
        data: grants.map(([code, scope]) => ({
          roleId: role!.id,
          permissionId: permissionIds.get(code)!,
          scope: scope as Scope,
        })),
      });
      report.rolesCreated.push(name);
    }

    const held = new Set(
      (await db.rolePermission.findMany({ where: { roleId: role.id }, select: { permissionId: true } })).map(
        (rp) => rp.permissionId,
      ),
    );
    const missing = (ROLE_FLOORS[name] ?? []).filter(([code]) => !held.has(permissionIds.get(code)!));
    if (missing.length > 0) {
      await db.rolePermission.createMany({
        data: missing.map(([code, scope]) => ({
          roleId: role.id,
          permissionId: permissionIds.get(code)!,
          scope,
        })),
        skipDuplicates: true,
      });
      report.floorGrantsAdded += missing.length;
    }
  }

  return report;
}
