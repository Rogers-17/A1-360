import { Prisma, type PrismaClient } from '../../generated/prisma/client';
import { audit, diffFields } from '../../audit';
import { can } from '../../auth/permissions';
import { employeeTeamFilter, scopeWhere } from '../../auth/scope';
import { createsSupervisorLoop } from '../../people/rules';
import type { EmployeeFields } from '../../people/schemas';
import { conflict, invalid, notFound } from '../errors';
import { checkCanClose, type Db, type PeopleActor } from './access';

export type EmployeeRow = {
  id: number;
  userId: string;
  staffId: string;
  name: string;
  email: string;
  jobTitle: string;
  department: { id: number; name: string } | null;
  supervisor: { id: number; name: string } | null;
  startDate: string | null;
  isActive: boolean;
};

export type EmployeeDetail = EmployeeRow & {
  phone: string | null;
  accountActive: boolean;
  endedAt: string | null;
  endReason: string | null;
  reports: { id: number; name: string }[];
  /** Only for people who manage employees (HR needs it in an emergency). */
  emergencyContact: { name: string | null; relationship: string | null; phone: string | null } | null;
  canManage: boolean;
};

export const toDate = (day: string | null) => (day ? new Date(`${day}T00:00:00Z`) : null);
const fromDate = (date: Date | null) => (date ? date.toISOString().slice(0, 10) : null);

const rowSelect = {
  id: true,
  userId: true,
  staffId: true,
  jobTitle: true,
  startDate: true,
  isActive: true,
  user: { select: { name: true, email: true } },
  department: { select: { id: true, name: true } },
  supervisor: { select: { id: true, user: { select: { name: true } } } },
} satisfies Prisma.EmployeeSelect;

type RowData = Prisma.EmployeeGetPayload<{ select: typeof rowSelect }>;

const toRow = (e: RowData): EmployeeRow => ({
  id: e.id,
  userId: e.userId,
  staffId: e.staffId,
  name: e.user.name,
  email: e.user.email,
  jobTitle: e.jobTitle,
  department: e.department,
  supervisor: e.supervisor ? { id: e.supervisor.id, name: e.supervisor.user.name } : null,
  startDate: fromDate(e.startDate),
  isActive: e.isActive,
});

/** The records this actor reaches with `code`; null when none. */
function scopeFor(actor: PeopleActor, code: 'view_employees' | 'manage_employees') {
  return scopeWhere<Prisma.EmployeeWhereInput>(actor.permissions, code, { team: employeeTeamFilter(actor.userId) });
}

export async function listEmployees(
  db: PrismaClient,
  actor: PeopleActor,
  query: { q: string; departmentId?: number; inactive: boolean; page: number; pageSize: number },
): Promise<{ rows: EmployeeRow[]; total: number; page: number; pageSize: number }> {
  const scope = scopeFor(actor, 'view_employees');
  if (!scope) return { rows: [], total: 0, page: query.page, pageSize: query.pageSize };
  const where: Prisma.EmployeeWhereInput = {
    AND: [
      scope,
      query.inactive ? {} : { isActive: true },
      query.departmentId ? { departmentId: query.departmentId } : {},
      query.q
        ? {
            OR: [
              { staffId: { contains: query.q } },
              { jobTitle: { contains: query.q } },
              { user: { name: { contains: query.q } } },
              { user: { email: { contains: query.q } } },
              { department: { name: { contains: query.q } } },
            ],
          }
        : {},
    ],
  };
  const [total, rows] = await Promise.all([
    db.employee.count({ where }),
    db.employee.findMany({
      where,
      select: rowSelect,
      orderBy: { user: { name: 'asc' } },
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ]);
  return { rows: rows.map(toRow), total, page: query.page, pageSize: query.pageSize };
}

/** One record, looked up WITH the scope: outside it answers 404, like a missing record. */
async function findInScope(db: Db, actor: PeopleActor, id: number, code: 'view_employees' | 'manage_employees') {
  const scope = scopeFor(actor, code);
  const found = scope ? await db.employee.findFirst({ where: { AND: [{ id }, scope] }, select: { id: true } }) : null;
  if (!found) throw notFound('That employee is not on the register (or not in your team).');
  return found;
}

export async function getEmployee(db: PrismaClient, actor: PeopleActor, id: number): Promise<EmployeeDetail> {
  await findInScope(db, actor, id, 'view_employees');
  const e = await db.employee.findUniqueOrThrow({
    where: { id },
    select: {
      ...rowSelect,
      phone: true,
      endedAt: true,
      endReason: true,
      user: { select: { name: true, email: true, profile: { select: { isActive: true } }, personalProfile: true } },
      reports: { where: { isActive: true }, select: { id: true, user: { select: { name: true } } }, orderBy: { user: { name: 'asc' } } },
    },
  });
  const canManage = can(actor.permissions, 'manage_employees') && !!scopeFor(actor, 'manage_employees');
  const p = e.user.personalProfile;
  return {
    ...toRow(e),
    phone: e.phone,
    accountActive: e.user.profile?.isActive ?? false,
    endedAt: e.endedAt?.toISOString() ?? null,
    endReason: e.endReason,
    reports: e.reports.map((r) => ({ id: r.id, name: r.user.name })),
    emergencyContact: canManage && p ? { name: p.emergencyName, relationship: p.emergencyRelationship, phone: p.emergencyPhone } : null,
    canManage,
  };
}

/**
 * Department and supervisor checks for a new or edited record. A retired
 * department or inactive supervisor may be kept, but not newly chosen; a
 * supervisor may not create a loop (Palm Nova only refused self).
 */
export async function checkEmployeeLinks(
  db: Db,
  employeeId: number | null,
  input: Pick<EmployeeFields, 'departmentId' | 'supervisorId'>,
  current: { departmentId: number | null; supervisorId: number | null } | null,
  fieldPrefix = '',
): Promise<void> {
  const fields: Record<string, string> = {};
  if (input.departmentId && input.departmentId !== current?.departmentId) {
    const d = await db.department.findUnique({ where: { id: input.departmentId }, select: { isActive: true } });
    if (!d) fields[`${fieldPrefix}departmentId`] = 'Pick a department from the list.';
    else if (!d.isActive) fields[`${fieldPrefix}departmentId`] = 'That department is no longer offered.';
  }
  if (input.supervisorId) {
    if (employeeId !== null && input.supervisorId === employeeId) {
      fields[`${fieldPrefix}supervisorId`] = 'An employee cannot be their own supervisor.';
    } else if (input.supervisorId !== current?.supervisorId) {
      const s = await db.employee.findUnique({ where: { id: input.supervisorId }, select: { isActive: true } });
      if (!s) fields[`${fieldPrefix}supervisorId`] = 'Pick a supervisor from the list.';
      else if (!s.isActive) fields[`${fieldPrefix}supervisorId`] = 'That person no longer works here.';
      else if (employeeId !== null) {
        const all = await db.employee.findMany({ select: { id: true, supervisorId: true } });
        const map = new Map(all.map((x) => [x.id, x.supervisorId]));
        if (createsSupervisorLoop(employeeId, input.supervisorId, map)) {
          fields[`${fieldPrefix}supervisorId`] = 'That would make a loop: this person is already above them in the reporting line.';
        }
      }
    }
  }
  if (Object.keys(fields).length > 0) throw invalid(fields);
}

export async function updateEmployee(db: PrismaClient, actor: PeopleActor, id: number, input: EmployeeFields): Promise<void> {
  await findInScope(db, actor, id, 'manage_employees');
  const current = await db.employee.findUniqueOrThrow({
    where: { id },
    select: { ...rowSelect, phone: true, departmentId: true, supervisorId: true },
  });
  const sameId = await db.employee.findUnique({ where: { staffId: input.staffId }, select: { id: true } });
  if (sameId && sameId.id !== id) throw invalid({ staffId: 'That staff ID is already on the register.' });
  await checkEmployeeLinks(db, id, input, current);

  try {
    await db.employee.update({
      where: { id },
      data: {
        staffId: input.staffId,
        jobTitle: input.jobTitle,
        departmentId: input.departmentId,
        phone: input.phone,
        supervisorId: input.supervisorId,
        startDate: toDate(input.startDate),
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw invalid({ staffId: 'That staff ID is already on the register.' });
    }
    throw error;
  }

  // Names, not ids, so the audit log reads well after a rename.
  const [dept, sup] = await Promise.all([
    input.departmentId ? db.department.findUnique({ where: { id: input.departmentId }, select: { name: true } }) : null,
    input.supervisorId ? db.employee.findUnique({ where: { id: input.supervisorId }, select: { user: { select: { name: true } } } }) : null,
  ]);
  const before = {
    staffId: current.staffId,
    jobTitle: current.jobTitle,
    department: current.department?.name ?? null,
    phone: current.phone,
    supervisor: current.supervisor?.user.name ?? null,
    startDate: fromDate(current.startDate),
  };
  const diff = diffFields(before, {
    staffId: input.staffId,
    jobTitle: input.jobTitle,
    department: dept?.name ?? null,
    phone: input.phone,
    supervisor: sup?.user.name ?? null,
    startDate: input.startDate,
  });
  if (diff.changed.length === 0) return;
  await audit(db, {
    actorId: actor.userId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    action: 'employee.updated',
    targetType: 'employee',
    targetId: String(id),
    summary: `Changed the staff record of ${current.user.name}`,
    details: { before: diff.before, after: diff.after },
  });
}

/** Ends employment and closes the account in one step (decision 3), keeping all history. */
export async function endEmployment(db: PrismaClient, actor: PeopleActor, id: number, reason: string, now: Date): Promise<void> {
  await findInScope(db, actor, id, 'manage_employees');
  const e = await db.employee.findUniqueOrThrow({ where: { id }, select: { isActive: true, userId: true, user: { select: { name: true } } } });
  if (!e.isActive) throw conflict('This employment has already ended.');
  await checkCanClose(db, actor, { id: e.userId, name: e.user.name }, 'closed');

  await db.$transaction(async (tx) => {
    await tx.employee.update({ where: { id }, data: { isActive: false, endedAt: now, endedById: actor.userId, endReason: reason } });
    await tx.userProfile.updateMany({ where: { userId: e.userId }, data: { isActive: false } });
    await tx.session.deleteMany({ where: { userId: e.userId } });
  });
  const meta = { actorId: actor.userId, ipAddress: actor.ipAddress, userAgent: actor.userAgent };
  await audit(db, { ...meta, action: 'employee.ended', targetType: 'employee', targetId: String(id), summary: `Ended the employment of ${e.user.name}`, details: { reason } });
  await audit(db, {
    ...meta,
    action: 'user.deactivated',
    targetType: 'user',
    targetId: e.userId,
    summary: `Closed the account of ${e.user.name} with their employment; signed out everywhere`,
    details: { reason },
  });
}

/** Puts a leaver back on the register. Their account stays closed until it is reactivated in Settings → Users. */
export async function reinstateEmployee(db: PrismaClient, actor: PeopleActor, id: number, reason: string): Promise<void> {
  await findInScope(db, actor, id, 'manage_employees');
  const e = await db.employee.findUniqueOrThrow({ where: { id }, select: { isActive: true, user: { select: { name: true } } } });
  if (e.isActive) throw conflict('This person is already on the register.');
  await db.employee.update({ where: { id }, data: { isActive: true, endedAt: null, endedById: null, endReason: null } });
  await audit(db, {
    actorId: actor.userId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    action: 'employee.reinstated',
    targetType: 'employee',
    targetId: String(id),
    summary: `Put ${e.user.name} back on the staff register`,
    details: { reason },
  });
}
