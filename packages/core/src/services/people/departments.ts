import { Prisma, type PrismaClient } from '../../generated/prisma/client';
import { audit, diffFields } from '../../audit';
import { normaliseName } from '../../people/rules';
import type { DepartmentCreate, DepartmentUpdate } from '../../people/schemas';
import { invalid, notFound, type Actor } from '../errors';

export type DepartmentView = { id: number; name: string; position: number; isActive: boolean; headcount: number };

const DUPLICATE = 'There is already a department with that name. Two spellings of one department is the thing this list exists to prevent.';

const isDuplicate = (error: unknown) => error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';

export async function listDepartments(db: PrismaClient, options: { activeOnly?: boolean } = {}): Promise<DepartmentView[]> {
  const rows = await db.department.findMany({
    where: options.activeOnly ? { isActive: true } : {},
    orderBy: [{ position: 'asc' }, { name: 'asc' }],
    select: { id: true, name: true, position: true, isActive: true, _count: { select: { employees: { where: { isActive: true } } } } },
  });
  return rows.map((d) => ({ id: d.id, name: d.name, position: d.position, isActive: d.isActive, headcount: d._count.employees }));
}

export async function getDepartment(db: PrismaClient, id: number): Promise<DepartmentView> {
  const d = (await listDepartments(db)).find((x) => x.id === id);
  if (!d) throw notFound('That department does not exist.');
  return d;
}

/** Same name ignoring case and spacing? (The unique index ignores case; spacing is collapsed before saving.) */
async function nameTaken(db: PrismaClient, name: string, exceptId?: number): Promise<boolean> {
  const found = await db.department.findUnique({ where: { name }, select: { id: true } });
  return !!found && found.id !== exceptId;
}

export async function createDepartment(db: PrismaClient, actor: Actor, input: DepartmentCreate): Promise<DepartmentView> {
  const name = normaliseName(input.name);
  if (await nameTaken(db, name)) throw invalid({ name: DUPLICATE });
  const position = input.position ?? ((await db.department.aggregate({ _max: { position: true } }))._max.position ?? 0) + 1;
  let id: number;
  try {
    id = (await db.department.create({ data: { name, position }, select: { id: true } })).id;
  } catch (error) {
    if (isDuplicate(error)) throw invalid({ name: DUPLICATE });
    throw error;
  }
  await audit(db, {
    actorId: actor.userId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    action: 'department.created',
    targetType: 'department',
    targetId: String(id),
    summary: `Added the ${name} department`,
    details: { after: { name, position } },
  });
  return getDepartment(db, id);
}

/** Rename, reorder, or stop offering it. Members keep a retired department. */
export async function updateDepartment(db: PrismaClient, actor: Actor, id: number, input: DepartmentUpdate): Promise<DepartmentView> {
  const current = await db.department.findUnique({ where: { id } });
  if (!current) throw notFound('That department does not exist.');
  const name = normaliseName(input.name);
  if (await nameTaken(db, name, id)) throw invalid({ name: DUPLICATE });
  const position = input.position ?? current.position;
  try {
    await db.department.update({
      where: { id },
      data: {
        name,
        position,
        isActive: input.isActive,
        ...(input.isActive !== current.isActive
          ? input.isActive
            ? { deactivatedAt: null, deactivatedById: null }
            : { deactivatedAt: new Date(), deactivatedById: actor.userId }
          : {}),
      },
    });
  } catch (error) {
    if (isDuplicate(error)) throw invalid({ name: DUPLICATE });
    throw error;
  }
  const diff = diffFields(
    { name: current.name, position: current.position, isActive: current.isActive },
    { name, position, isActive: input.isActive },
  );
  if (diff.changed.length > 0) {
    await audit(db, {
      actorId: actor.userId,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
      action: 'department.updated',
      targetType: 'department',
      targetId: String(id),
      summary: `Changed the ${name} department`,
      details: { before: diff.before, after: diff.after },
    });
  }
  return getDepartment(db, id);
}
