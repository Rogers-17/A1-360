import type { PrismaClient } from '../../generated/prisma/client';
import type { PeopleActor } from './access';
import { listDepartments } from './departments';
import { assignableRoleIds, listRoles } from './roles';

export type PeopleOptions = {
  /** Every role; `assignable` is false for one holding permissions the actor does not hold. */
  roles: { id: number; name: string; description: string; assignable: boolean }[];
  departments: { id: number; name: string }[];
  supervisors: { id: number; name: string; staffId: string }[];
};

/** The choices the account and employee forms offer. */
export async function peopleOptions(db: PrismaClient, actor: PeopleActor): Promise<PeopleOptions> {
  const [roles, assignable, departments, supervisors] = await Promise.all([
    listRoles(db),
    assignableRoleIds(db, actor),
    listDepartments(db, { activeOnly: true }),
    db.employee.findMany({
      where: { isActive: true },
      select: { id: true, staffId: true, user: { select: { name: true } } },
      orderBy: { user: { name: 'asc' } },
    }),
  ]);
  return {
    roles: roles.map((r) => ({ id: r.id, name: r.name, description: r.description, assignable: assignable.includes(r.id) })),
    departments: departments.map((d) => ({ id: d.id, name: d.name })),
    supervisors: supervisors.map((s) => ({ id: s.id, name: s.user.name, staffId: s.staffId })),
  };
}
