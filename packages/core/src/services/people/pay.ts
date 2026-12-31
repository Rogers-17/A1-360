import type { PrismaClient } from '../../generated/prisma/client';
import { audit } from '../../audit';
import { canForAll } from '../../auth/permissions';
import type { EmployeePayInput } from '../../people/schemas';
import { policySwitch } from '../../settings/policy';
import { invalid, notFound } from '../errors';
import type { PeopleActor } from './access';

/**
 * Bank, tax and pay (decision A3). Only HR holding manage_employees for
 * everyone reaches it; anyone else gets a 404, as if there were nothing.
 * Salary and pay grade are recorded only while the CEO's switch
 * (hr_salary_fields_enabled) is on. The audit log names the fields that
 * changed, never their values.
 */
export type EmployeePayView = {
  bankName: string;
  bankBranch: string;
  accountName: string;
  accountNumber: string;
  socialSecurityNo: string;
  taxId: string;
  salaryEnabled: boolean;
  /** Null while salaries are switched off, even if a value was recorded earlier. */
  salary: { payGrade: string; basicSalary: string | null; salaryCurrency: 'USD' | 'LRD' } | null;
  updatedAt: string | null;
};

async function salaryEnabled(db: PrismaClient): Promise<boolean> {
  const row = await db.policySetting.findUnique({ where: { key: 'hr_salary_fields_enabled' }, select: { value: true } });
  return policySwitch('hr_salary_fields_enabled', row?.value);
}

async function checkPayAccess(db: PrismaClient, actor: PeopleActor, id: number) {
  if (!canForAll(actor.permissions, 'manage_employees')) throw notFound();
  const e = await db.employee.findUnique({ where: { id }, select: { id: true, user: { select: { name: true } } } });
  if (!e) throw notFound('That employee is not on the register.');
  return e;
}

export async function getEmployeePay(db: PrismaClient, actor: PeopleActor, id: number): Promise<EmployeePayView> {
  await checkPayAccess(db, actor, id);
  const [pay, enabled] = await Promise.all([db.employeePay.findUnique({ where: { employeeId: id } }), salaryEnabled(db)]);
  return {
    bankName: pay?.bankName ?? '',
    bankBranch: pay?.bankBranch ?? '',
    accountName: pay?.accountName ?? '',
    accountNumber: pay?.accountNumber ?? '',
    socialSecurityNo: pay?.socialSecurityNo ?? '',
    taxId: pay?.taxId ?? '',
    salaryEnabled: enabled,
    salary: enabled
      ? { payGrade: pay?.payGrade ?? '', basicSalary: pay?.basicSalary?.toFixed(2) ?? null, salaryCurrency: pay?.salaryCurrency ?? 'USD' }
      : null,
    updatedAt: pay?.updatedAt.toISOString() ?? null,
  };
}

export async function updateEmployeePay(db: PrismaClient, actor: PeopleActor, id: number, input: EmployeePayInput): Promise<string[]> {
  const e = await checkPayAccess(db, actor, id);
  const enabled = await salaryEnabled(db);
  if (!enabled && (input.basicSalary !== null || input.payGrade !== '')) {
    throw invalid(
      { basicSalary: 'Salaries are not recorded yet. The CEO switches this on in Settings → Policy.' },
      'Salaries are not recorded yet.',
    );
  }
  const current = await db.employeePay.findUnique({ where: { employeeId: id } });
  const base = {
    bankName: input.bankName,
    bankBranch: input.bankBranch,
    accountName: input.accountName,
    accountNumber: input.accountNumber,
    socialSecurityNo: input.socialSecurityNo,
    taxId: input.taxId,
  };
  // While switched off, recorded salary values are kept, not wiped.
  const data = enabled ? { ...base, payGrade: input.payGrade, basicSalary: input.basicSalary, salaryCurrency: input.salaryCurrency } : base;

  const was: Record<string, string> = {
    bankName: current?.bankName ?? '',
    bankBranch: current?.bankBranch ?? '',
    accountName: current?.accountName ?? '',
    accountNumber: current?.accountNumber ?? '',
    socialSecurityNo: current?.socialSecurityNo ?? '',
    taxId: current?.taxId ?? '',
    payGrade: current?.payGrade ?? '',
    basicSalary: current?.basicSalary?.toFixed(2) ?? '',
    salaryCurrency: current?.salaryCurrency ?? 'USD',
  };
  const changed = Object.entries(data)
    .filter(([key, value]) => (value ?? '') !== was[key])
    .map(([key]) => key);
  if (changed.length === 0) return [];

  await db.employeePay.upsert({ where: { employeeId: id }, create: { employeeId: id, ...data }, update: data });
  await audit(db, {
    actorId: actor.userId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    action: 'employee.pay_updated',
    targetType: 'employee',
    targetId: String(id),
    summary: `Changed the bank, tax or pay details of ${e.user.name}: ${changed.join(', ')}`,
    details: { after: { fields: changed } },
  });
  return changed;
}
