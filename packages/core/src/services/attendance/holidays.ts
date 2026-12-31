import { Prisma, type PrismaClient } from '../../generated/prisma/client';
import { dayOf, startOfDay } from '../../attendance/time';
import { audit } from '../../audit';
import { invalid, notFound, type Actor } from '../errors';

/** The small P3 holiday list (decision B7). P11 takes it over as the public holiday list. */
export type HolidayView = { day: string; name: string; addedBy: string | null };

export async function listHolidays(db: PrismaClient, year: number): Promise<HolidayView[]> {
  const rows = await db.attendanceHoliday.findMany({
    where: { day: { gte: startOfDay(`${year}-01-01`), lte: startOfDay(`${year}-12-31`) } },
    orderBy: { day: 'asc' },
    select: { day: true, name: true, createdBy: { select: { name: true } } },
  });
  return rows.map((r) => ({ day: dayOf(r.day), name: r.name, addedBy: r.createdBy?.name ?? null }));
}

export async function addHoliday(db: PrismaClient, actor: Actor, input: { day: string; name: string }): Promise<HolidayView> {
  try {
    await db.attendanceHoliday.create({ data: { day: startOfDay(input.day), name: input.name, createdById: actor.userId } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') throw invalid({ day: 'That day is already a holiday.' });
    throw error;
  }
  await audit(db, {
    actorId: actor.userId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    action: 'attendance.holiday_added',
    targetType: 'holiday',
    targetId: input.day,
    summary: `Made ${input.day} a holiday: ${input.name}`,
  });
  return { day: input.day, name: input.name, addedBy: null };
}

export async function removeHoliday(db: PrismaClient, actor: Actor, day: string): Promise<void> {
  const row = await db.attendanceHoliday.findUnique({ where: { day: startOfDay(day) } });
  if (!row) throw notFound('That day is not a holiday.');
  await db.attendanceHoliday.delete({ where: { day: startOfDay(day) } });
  await audit(db, {
    actorId: actor.userId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    action: 'attendance.holiday_removed',
    targetType: 'holiday',
    targetId: day,
    summary: `${day} is no longer a holiday (was: ${row.name})`,
  });
}
