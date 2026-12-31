import { Prisma, type PrismaClient } from '../../generated/prisma/client';
import { audit, diffFields } from '../../audit';
import { can, canForAll } from '../../auth/permissions';
import { employeeTeamFilter, scopeWhere } from '../../auth/scope';
import { createsSupervisorLoop, employmentStatus, type EmploymentStatus } from '../../people/rules';
import type { EmployeeContract, EmployeeFields } from '../../people/schemas';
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
  /** Active, on probation, or left (canvas HR status column). */
  status: EmploymentStatus;
  /** The photo's last-changed time (its cache key), or null when there is no photo. */
  photoUpdatedAt: string | null;
  /** For the avatar when there is no photo: a male or female figure (Rogers, 31 Dec 2026). */
  gender: 'male' | 'female' | null;
};

/** The staff list's filter counts, in the viewer's scope: by status, and by department for the status asked. */
export type EmployeeFacets = {
  totals: { active: number; left: number };
  departments: { id: number; name: string; count: number }[];
};

export type EmployeeListQuery = {
  q: string;
  departmentId?: number;
  status: 'active' | 'left';
  sort: 'name' | '-name' | 'department' | '-department';
  page: number;
  pageSize: number;
};

export type EmployeeDetail = EmployeeRow & {
  phone: string | null;
  /** The account's role names (identity card). */
  roles: string[];
  accountActive: boolean;
  endedAt: string | null;
  endReason: string | null;
  reports: { id: number; name: string }[];
  /** Only for people who manage employees (HR needs it in an emergency). */
  emergencyContact: { name: string | null; relationship: string | null; phone: string | null } | null;
  /** Employment terms: seen by everyone who may see the record. */
  contract: {
    contractType: string;
    contractEndsOn: string | null;
    probationEndsOn: string | null;
    workLocation: string;
    qualification: string;
    workExperience: string;
  };
  /** HR only: notes, and the personal details the person keeps in My profile. */
  hrNotes: string | null;
  personal: {
    dateOfBirth: string | null;
    gender: string | null;
    maritalStatus: string | null;
    fatherName: string | null;
    motherName: string | null;
    personalPhone: string | null;
    address: string;
    permanentAddress: string;
  } | null;
  canManage: boolean;
  /** HR with scope "all": may open the Pay tab. */
  canManagePay: boolean;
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
  contractType: true,
  probationEndsOn: true,
  user: { select: { name: true, email: true, personalProfile: { select: { photoKey: true, photoUpdatedAt: true, gender: true } } } },
  department: { select: { id: true, name: true } },
  supervisor: { select: { id: true, user: { select: { name: true } } } },
} satisfies Prisma.EmployeeSelect;

type RowData = Prisma.EmployeeGetPayload<{ select: typeof rowSelect }>;

const toRow = (e: RowData, today: string): EmployeeRow => ({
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
  status: employmentStatus({ isActive: e.isActive, contractType: e.contractType, probationEndsOn: fromDate(e.probationEndsOn) }, today),
  photoUpdatedAt: photoTime(e.user.personalProfile),
  gender: e.user.personalProfile?.gender ?? null,
});

const photoTime = (p: { photoKey: string | null; photoUpdatedAt: Date | null } | null) =>
  p?.photoKey && p.photoUpdatedAt ? p.photoUpdatedAt.toISOString() : null;

const ORDER: Record<EmployeeListQuery['sort'], Prisma.EmployeeOrderByWithRelationInput[]> = {
  name: [{ user: { name: 'asc' } }, { id: 'asc' }],
  '-name': [{ user: { name: 'desc' } }, { id: 'desc' }],
  department: [{ department: { name: 'asc' } }, { user: { name: 'asc' } }, { id: 'asc' }],
  '-department': [{ department: { name: 'desc' } }, { user: { name: 'asc' } }, { id: 'asc' }],
};

/** The records this actor reaches with `code`; null when none. */
function scopeFor(actor: PeopleActor, code: 'view_employees' | 'manage_employees') {
  return scopeWhere<Prisma.EmployeeWhereInput>(actor.permissions, code, { team: employeeTeamFilter(actor.userId) });
}

/**
 * The staff list. Page 1 also carries the filter counts (department chips and
 * the tab total), counted in the same scope and status, ignoring search.
 */
export async function listEmployees(
  db: PrismaClient,
  actor: PeopleActor,
  query: EmployeeListQuery,
  now: Date = new Date(),
): Promise<{ rows: EmployeeRow[]; total: number; page: number; pageSize: number; facets: EmployeeFacets | null }> {
  const scope = scopeFor(actor, 'view_employees');
  if (!scope) return { rows: [], total: 0, page: query.page, pageSize: query.pageSize, facets: query.page === 1 ? { totals: { active: 0, left: 0 }, departments: [] } : null };
  const reach: Prisma.EmployeeWhereInput = { AND: [scope, { isActive: query.status === 'active' }] };
  const where: Prisma.EmployeeWhereInput = {
    AND: [
      reach,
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
  const [total, rows, facets] = await Promise.all([
    db.employee.count({ where }),
    db.employee.findMany({
      where,
      select: rowSelect,
      orderBy: ORDER[query.sort],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    query.page === 1 ? employeeFacets(db, scope, reach) : Promise.resolve(null),
  ]);
  const today = now.toISOString().slice(0, 10);
  return { rows: rows.map((r) => toRow(r, today)), total, page: query.page, pageSize: query.pageSize, facets };
}

async function employeeFacets(db: PrismaClient, scope: Prisma.EmployeeWhereInput, reach: Prisma.EmployeeWhereInput): Promise<EmployeeFacets> {
  const [statuses, groups] = await Promise.all([
    db.employee.groupBy({ by: ['isActive'], where: scope, _count: { _all: true } }),
    db.employee.groupBy({ by: ['departmentId'], where: { AND: [reach, { departmentId: { not: null } }] }, _count: { _all: true } }),
  ]);
  const counts = new Map(groups.map((g) => [g.departmentId!, g._count._all]));
  const departments = counts.size
    ? await db.department.findMany({ where: { id: { in: [...counts.keys()] } }, select: { id: true, name: true }, orderBy: [{ position: 'asc' }, { name: 'asc' }] })
    : [];
  const totals = { active: 0, left: 0 };
  for (const s of statuses) totals[s.isActive ? 'active' : 'left'] = s._count._all;
  return { totals, departments: departments.map((d) => ({ id: d.id, name: d.name, count: counts.get(d.id)! })) };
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
      contractType: true,
      contractEndsOn: true,
      probationEndsOn: true,
      workLocation: true,
      qualification: true,
      workExperience: true,
      hrNotes: true,
      user: {
        select: {
          name: true,
          email: true,
          profile: { select: { isActive: true } },
          personalProfile: true,
          roles: { select: { role: { select: { name: true } } }, orderBy: { role: { name: 'asc' } } },
        },
      },
      reports: { where: { isActive: true }, select: { id: true, user: { select: { name: true } } }, orderBy: { user: { name: 'asc' } } },
    },
  });
  const canManage = can(actor.permissions, 'manage_employees') && !!scopeFor(actor, 'manage_employees');
  const p = e.user.personalProfile;
  return {
    ...toRow(e, new Date().toISOString().slice(0, 10)),
    phone: e.phone,
    roles: e.user.roles.map((r) => r.role.name),
    accountActive: e.user.profile?.isActive ?? false,
    endedAt: e.endedAt?.toISOString() ?? null,
    endReason: e.endReason,
    reports: e.reports.map((r) => ({ id: r.id, name: r.user.name })),
    emergencyContact: canManage && p ? { name: p.emergencyName, relationship: p.emergencyRelationship, phone: p.emergencyPhone } : null,
    contract: {
      contractType: e.contractType,
      contractEndsOn: fromDate(e.contractEndsOn),
      probationEndsOn: fromDate(e.probationEndsOn),
      workLocation: e.workLocation,
      qualification: e.qualification,
      workExperience: e.workExperience,
    },
    hrNotes: canManage ? e.hrNotes : null,
    personal: canManage
      ? {
          dateOfBirth: fromDate(p?.dateOfBirth ?? null),
          gender: p?.gender ?? null,
          maritalStatus: p?.maritalStatus ?? null,
          fatherName: p?.fatherName ?? null,
          motherName: p?.motherName ?? null,
          personalPhone: p?.personalPhone ?? null,
          address: p?.address ?? '',
          permanentAddress: p?.permanentAddress ?? '',
        }
      : null,
    canManage,
    canManagePay: canForAll(actor.permissions, 'manage_employees'),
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

const CONTRACT_LABELS: Record<EmployeeContract['contractType'], string> = {
  permanent: 'Permanent',
  fixed_term: 'Fixed term',
  probation: 'Probation',
  casual: 'Casual',
  intern: 'Intern',
  consultant: 'Consultant',
};

/** HR's employment terms. HR notes are audited by name only, like personal details. */
export async function updateEmployeeContract(db: PrismaClient, actor: PeopleActor, id: number, input: EmployeeContract): Promise<void> {
  await findInScope(db, actor, id, 'manage_employees');
  const current = await db.employee.findUniqueOrThrow({
    where: { id },
    select: {
      startDate: true,
      contractType: true,
      contractEndsOn: true,
      probationEndsOn: true,
      workLocation: true,
      qualification: true,
      workExperience: true,
      hrNotes: true,
      user: { select: { name: true } },
    },
  });
  const fields: Record<string, string> = {};
  const start = fromDate(current.startDate);
  if (input.contractType === 'fixed_term' && !input.contractEndsOn) fields.contractEndsOn = 'A fixed-term contract needs an end date.';
  if (input.contractType === 'probation' && !input.probationEndsOn) fields.probationEndsOn = 'Say when the probation ends.';
  if (start && input.contractEndsOn && input.contractEndsOn < start) fields.contractEndsOn = `The contract can’t end before the start date (${start}).`;
  if (start && input.probationEndsOn && input.probationEndsOn < start) fields.probationEndsOn = `Probation can’t end before the start date (${start}).`;
  if (input.contractEndsOn && input.probationEndsOn && input.probationEndsOn > input.contractEndsOn) {
    fields.probationEndsOn = 'Probation can’t end after the contract does.';
  }
  if (Object.keys(fields).length > 0) throw invalid(fields);

  const before = {
    contractType: CONTRACT_LABELS[current.contractType],
    contractEndsOn: fromDate(current.contractEndsOn),
    probationEndsOn: fromDate(current.probationEndsOn),
    workLocation: current.workLocation,
    qualification: current.qualification,
    workExperience: current.workExperience,
  };
  const after = { ...input, contractType: CONTRACT_LABELS[input.contractType] };
  const diff = diffFields(before, {
    contractType: after.contractType,
    contractEndsOn: after.contractEndsOn,
    probationEndsOn: after.probationEndsOn,
    workLocation: after.workLocation,
    qualification: after.qualification,
    workExperience: after.workExperience,
  });
  const notesChanged = input.hrNotes !== current.hrNotes;
  if (diff.changed.length === 0 && !notesChanged) return;

  await db.employee.update({
    where: { id },
    data: {
      contractType: input.contractType,
      contractEndsOn: toDate(input.contractEndsOn),
      probationEndsOn: toDate(input.probationEndsOn),
      workLocation: input.workLocation,
      qualification: input.qualification,
      workExperience: input.workExperience,
      hrNotes: input.hrNotes,
    },
  });
  await audit(db, {
    actorId: actor.userId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    action: 'employee.contract_updated',
    targetType: 'employee',
    targetId: String(id),
    summary: `Changed the employment terms of ${current.user.name}${notesChanged ? ' (HR notes changed)' : ''}`,
    details: { before: diff.before, after: { ...diff.after, ...(notesChanged ? { hrNotes: '(changed)' } : {}) } },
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
