import type { PrismaClient } from '../../generated/prisma/client';
import { audit, diffFields } from '../../audit';
import type { CompanyInput } from '../../settings/schemas';
import type { Actor } from '../errors';

export const DEFAULT_COMPANY_NAME = 'A-1 Technical Engineering Solutions Ltd';

const LABELS: Record<keyof CompanyInput, string> = {
  legalName: 'legal name',
  shortName: 'short name',
  address: 'address',
  phone: 'phone',
  email: 'email',
  taxNumber: 'tax ID',
  registrationNumber: 'registration number',
};

export type CompanyView = CompanyInput & { updatedAt: string; updatedBy: string | null };

type Row = CompanyInput & { updatedAt: Date; updatedBy: { name: string } | null };

const toView = (row: Row): CompanyView => ({
  legalName: row.legalName,
  shortName: row.shortName,
  address: row.address,
  phone: row.phone,
  email: row.email,
  taxNumber: row.taxNumber,
  registrationNumber: row.registrationNumber,
  updatedAt: row.updatedAt.toISOString(),
  updatedBy: row.updatedBy?.name ?? null,
});

async function loadRow(db: PrismaClient): Promise<Row> {
  // The single row (id 1), made on first read if the seed has not run (Palm Nova's get_or_create).
  return db.companyDetail.upsert({
    where: { id: 1 },
    create: { id: 1, legalName: DEFAULT_COMPANY_NAME },
    update: {},
    include: { updatedBy: { select: { name: true } } },
  });
}

export async function getCompany(db: PrismaClient): Promise<CompanyView> {
  return toView(await loadRow(db));
}

/** Saves the company details. Writes one audit entry with the fields that changed, or nothing if none did. */
export async function updateCompany(db: PrismaClient, actor: Actor, input: CompanyInput): Promise<CompanyView> {
  const current = toView(await loadRow(db));
  const { before, after, changed } = diffFields<CompanyInput>(current, input);
  if (changed.length === 0) return current;

  const row = await db.companyDetail.update({
    where: { id: 1 },
    data: { ...input, updatedById: actor.userId },
    include: { updatedBy: { select: { name: true } } },
  });
  await audit(db, {
    action: 'company.updated',
    actorId: actor.userId,
    targetType: 'company',
    targetId: '1',
    summary: `Changed company details: ${changed.map((k) => LABELS[k]).join(', ')}`,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    details: { before, after },
  });
  return toView(row);
}
