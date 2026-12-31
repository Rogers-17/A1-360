import type { PrismaClient } from '../../generated/prisma/client';
import { audit } from '../../audit';
import { checkDateOfBirth, normaliseLink, type LinkKind } from '../../people/rules';
import type { ProfileInput } from '../../people/schemas';
import { invalid, notFound, type Actor } from '../errors';

/** My profile: account facts (read-only here), register facts (HR edits them) and my own details. */
export type OwnProfile = {
  name: string;
  email: string;
  roles: string[];
  employee: {
    id: number;
    staffId: string;
    jobTitle: string;
    department: string | null;
    supervisor: string | null;
    startDate: string | null;
    contractType: string;
    contractEndsOn: string | null;
    probationEndsOn: string | null;
    workLocation: string;
    qualification: string;
    workExperience: string;
  } | null;
  /** My own bank and tax numbers (never my salary: HR keeps that). */
  pay: { bankName: string; bankBranch: string; accountName: string; accountNumber: string; socialSecurityNo: string; taxId: string } | null;
  details: {
    dateOfBirth: string | null;
    showBirthday: boolean;
    bio: string;
    personalPhone: string | null;
    address: string;
    emergencyName: string | null;
    emergencyRelationship: string | null;
    emergencyPhone: string | null;
    gender: 'female' | 'male' | null;
    maritalStatus: 'single' | 'married' | 'divorced' | 'widowed' | null;
    fatherName: string | null;
    motherName: string | null;
    permanentAddress: string;
    linkedinUrl: string | null;
    xUrl: string | null;
    facebookUrl: string | null;
    websiteUrl: string | null;
  };
  photo: { updatedAt: string } | null;
};

export type SecurityInfo = { email: string; lastSignInAt: string | null; createdAt: string; failedSignIns: number };

export type ActivityEntry = { id: number; action: string; summary: string; at: string; byMe: boolean; by: string | null };

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

export async function getOwnProfile(db: PrismaClient, userId: string): Promise<OwnProfile> {
  const u = await db.user.findUnique({
    where: { id: userId },
    select: {
      name: true,
      email: true,
      roles: { select: { role: { select: { name: true } } } },
      employee: {
        select: {
          id: true,
          staffId: true,
          jobTitle: true,
          startDate: true,
          contractType: true,
          contractEndsOn: true,
          probationEndsOn: true,
          workLocation: true,
          qualification: true,
          workExperience: true,
          department: { select: { name: true } },
          supervisor: { select: { user: { select: { name: true } } } },
          pay: {
            select: { bankName: true, bankBranch: true, accountName: true, accountNumber: true, socialSecurityNo: true, taxId: true },
          },
        },
      },
      personalProfile: true,
    },
  });
  if (!u) throw notFound();
  const p = u.personalProfile;
  return {
    name: u.name,
    email: u.email,
    roles: u.roles.map((r) => r.role.name).sort(),
    employee: u.employee
      ? {
          id: u.employee.id,
          staffId: u.employee.staffId,
          jobTitle: u.employee.jobTitle,
          department: u.employee.department?.name ?? null,
          supervisor: u.employee.supervisor?.user.name ?? null,
          startDate: day(u.employee.startDate),
          contractType: u.employee.contractType,
          contractEndsOn: day(u.employee.contractEndsOn),
          probationEndsOn: day(u.employee.probationEndsOn),
          workLocation: u.employee.workLocation,
          qualification: u.employee.qualification,
          workExperience: u.employee.workExperience,
        }
      : null,
    pay: u.employee?.pay ?? null,
    details: {
      dateOfBirth: day(p?.dateOfBirth ?? null),
      showBirthday: p?.showBirthday ?? true,
      bio: p?.bio ?? '',
      personalPhone: p?.personalPhone ?? null,
      address: p?.address ?? '',
      emergencyName: p?.emergencyName ?? null,
      emergencyRelationship: p?.emergencyRelationship ?? null,
      emergencyPhone: p?.emergencyPhone ?? null,
      gender: p?.gender ?? null,
      maritalStatus: p?.maritalStatus ?? null,
      fatherName: p?.fatherName ?? null,
      motherName: p?.motherName ?? null,
      permanentAddress: p?.permanentAddress ?? '',
      linkedinUrl: p?.linkedinUrl ?? null,
      xUrl: p?.xUrl ?? null,
      facebookUrl: p?.facebookUrl ?? null,
      websiteUrl: p?.websiteUrl ?? null,
    },
    photo: p?.photoKey && p.photoUpdatedAt ? { updatedAt: p.photoUpdatedAt.toISOString() } : null,
  };
}

const LINK_FIELDS: [keyof ProfileInput & `${string}Url`, LinkKind][] = [
  ['linkedinUrl', 'linkedin'],
  ['xUrl', 'x'],
  ['facebookUrl', 'facebook'],
  ['websiteUrl', 'website'],
];

/**
 * Saves my own details. The audit entry names the fields that changed, never
 * their values (personal data). Returns the changed field names; none means
 * nothing was written.
 */
export async function updateOwnProfile(db: PrismaClient, actor: Actor, input: ProfileInput, today: string): Promise<string[]> {
  const fields: Record<string, string> = {};
  const values: OwnProfile['details'] = { ...input };
  if (input.dateOfBirth) {
    const problem = checkDateOfBirth(input.dateOfBirth, today);
    if (problem) fields.dateOfBirth = problem;
  }
  for (const [field, kind] of LINK_FIELDS) {
    const raw = input[field];
    if (!raw) continue;
    const link = normaliseLink(kind, raw);
    if (link.ok) values[field] = link.value;
    else fields[field] = link.message;
  }
  if (input.emergencyName && !input.emergencyPhone) fields.emergencyPhone = `Add a number for ${input.emergencyName}.`;
  if (input.emergencyPhone && !input.emergencyName) fields.emergencyName = 'Whose number is this?';
  if (Object.keys(fields).length > 0) throw invalid(fields);

  const current = (await getOwnProfile(db, actor.userId)).details;
  const changed = (Object.keys(values) as (keyof OwnProfile['details'])[]).filter((k) => values[k] !== current[k]);
  if (changed.length === 0) return [];

  const data = { ...values, dateOfBirth: values.dateOfBirth ? new Date(`${values.dateOfBirth}T00:00:00Z`) : null };
  await db.personalProfile.upsert({ where: { userId: actor.userId }, create: { userId: actor.userId, ...data }, update: data });
  await audit(db, {
    actorId: actor.userId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    action: 'profile.updated',
    targetType: 'personal_profile',
    targetId: actor.userId,
    summary: `Updated own profile: ${changed.join(', ')}`,
    details: { after: { fields: changed } },
  });
  return changed;
}

export async function getSecurityInfo(db: PrismaClient, userId: string): Promise<SecurityInfo> {
  const u = await db.user.findUnique({
    where: { id: userId },
    select: { email: true, createdAt: true, profile: { select: { lastSignInAt: true, failedSignIns: true } } },
  });
  if (!u) throw notFound();
  return {
    email: u.email,
    createdAt: u.createdAt.toISOString(),
    lastSignInAt: u.profile?.lastSignInAt?.toISOString() ?? null,
    failedSignIns: u.profile?.failedSignIns ?? 0,
  };
}

/** What happened to or by me: entries where I acted, or the target is my account, profile or staff record. */
export async function getOwnActivity(
  db: PrismaClient,
  userId: string,
  page: number,
  pageSize: number,
): Promise<{ rows: ActivityEntry[]; total: number; page: number; pageSize: number }> {
  const employee = await db.employee.findUnique({ where: { userId }, select: { id: true } });
  const where = {
    OR: [
      { actorId: userId },
      { targetType: 'user', targetId: userId },
      { targetType: 'personal_profile', targetId: userId },
      ...(employee ? [{ targetType: 'employee', targetId: String(employee.id) }] : []),
    ],
  };
  const [total, rows] = await Promise.all([
    db.auditEntry.count({ where }),
    db.auditEntry.findMany({
      where,
      orderBy: { id: 'desc' },
      skip: (page - 1) * pageSize,
      take: pageSize,
      select: { id: true, action: true, summary: true, createdAt: true, actorId: true, actor: { select: { name: true } } },
    }),
  ]);
  return {
    total,
    page,
    pageSize,
    rows: rows.map((r) => ({
      id: r.id,
      action: r.action,
      summary: r.summary,
      at: r.createdAt.toISOString(),
      byMe: r.actorId === userId,
      by: r.actorId === userId ? null : (r.actor?.name ?? null),
    })),
  };
}
