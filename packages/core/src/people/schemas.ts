import { z } from 'zod';
import { isPermissionCode } from '../auth/permissions';
import type { PermissionCode, Scope } from '../auth/registry';
import { PHONE_MESSAGE, PHONE_PATTERN } from './rules';

/**
 * Zod schemas for users, roles, employees, departments and profiles (P2).
 * The API parses with these; a failure becomes a 400 with one message per field.
 */

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `At most ${max} characters.`)
    .default('')
    .transform((v) => (v === '' ? null : v));

const requiredText = (max: number, message: string) =>
  z.string(message).trim().min(1, message).max(max, `At most ${max} characters.`);

const optionalPhone = z
  .string()
  .trim()
  .default('')
  .refine((v) => v === '' || PHONE_PATTERN.test(v), PHONE_MESSAGE)
  .transform((v) => (v === '' ? null : v.replace(/\s+/g, ' ')));

/** YYYY-MM-DD, a real calendar date, or blank (null). */
const optionalDate = z
  .string()
  .trim()
  .default('')
  .refine((v) => {
    if (v === '') return true;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, 'Use a date like 2026-12-30.')
  .transform((v) => (v === '' ? null : v));

const optionalId = z.coerce.number().int().positive().nullable().default(null);

export const email = z
  .string('Enter an email address.')
  .trim()
  .toLowerCase()
  .max(191, 'At most 191 characters.')
  .pipe(z.email('Enter a valid email address.'));

export const reasonInput = z.object({
  reason: requiredText(300, 'Say why (3 to 300 characters). It goes in the audit log.').min(3, 'Say why (3 to 300 characters). It goes in the audit log.'),
});

export const listQuery = z.object({
  q: z.string().trim().max(100).default(''),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
});

// Employees --------------------------------------------------------------

export const employeeFields = z.object({
  staffId: requiredText(30, 'A staff ID is what the register is keyed on, so somebody on it needs one.'),
  jobTitle: z.string().trim().max(120, 'At most 120 characters.').default(''),
  departmentId: optionalId,
  phone: optionalPhone,
  supervisorId: optionalId,
  startDate: optionalDate,
});
export type EmployeeFields = z.infer<typeof employeeFields>;

/** A new staff-register record: the staff ID is given by the server (Settings → Numbering). */
export const newEmployeeFields = employeeFields.omit({ staffId: true });

export const employeeListQuery = listQuery.extend({
  departmentId: z.coerce.number().int().positive().optional(),
  /** "left": only people whose employment has ended. */
  status: z.enum(['active', 'left']).default('active'),
  sort: z.enum(['name', '-name', 'department', '-department']).default('name'),
});

// Accounts ---------------------------------------------------------------

const roleIds = z
  .array(z.coerce.number().int().positive())
  .min(1, 'Give the person at least one role.')
  .max(20)
  .transform((ids) => [...new Set(ids)]);

/** Settings → Users → New, and HR onboarding: the same input, the same service. */
export const accountCreate = z.object({
  name: requiredText(191, 'Enter the person’s full name.'),
  email,
  roleIds,
  employee: newEmployeeFields.nullable().default(null),
});
export type AccountCreate = z.infer<typeof accountCreate>;

export const accountUpdate = z.object({
  name: requiredText(191, 'Enter the person’s full name.'),
  email,
  roleIds,
});
export type AccountUpdate = z.infer<typeof accountUpdate>;

export const userListQuery = listQuery.extend({
  status: z.enum(['active', 'inactive', 'all']).default('active'),
});

// Roles ------------------------------------------------------------------

const SCOPES = ['all', 'team', 'projects'] as const satisfies readonly Scope[];

export const grantInput = z.object({
  code: z
    .string()
    .refine((c): c is PermissionCode => isPermissionCode(c), { message: 'That is not a permission in this system.' })
    .transform((c) => c as PermissionCode),
  scope: z.enum(SCOPES).default('all'),
});

export const roleInput = z.object({
  name: requiredText(64, 'Give the role a name.'),
  description: z.string().trim().max(255, 'At most 255 characters.').default(''),
  grants: z
    .array(grantInput)
    .max(200)
    .refine((list) => new Set(list.map((g) => g.code)).size === list.length, 'Each permission can be granted once.'),
});
export type RoleInput = z.infer<typeof roleInput>;

// Departments ------------------------------------------------------------

export const departmentCreate = z.object({
  name: requiredText(80, 'Give the department a name.'),
  position: z.coerce.number().int().min(0).max(10_000).optional(),
});
export const departmentUpdate = departmentCreate.extend({ isActive: z.boolean() });
export type DepartmentCreate = z.infer<typeof departmentCreate>;
export type DepartmentUpdate = z.infer<typeof departmentUpdate>;

// Own profile ------------------------------------------------------------

/** The person's own details. Cross-field checks (age, links, contact pairs) run in the service. */
export const profileInput = z.object({
  dateOfBirth: optionalDate,
  showBirthday: z.boolean().default(true),
  bio: z.string().trim().max(280, 'At most 280 characters.').default(''),
  personalPhone: optionalPhone,
  address: z.string().trim().max(200, 'At most 200 characters.').default(''),
  emergencyName: optionalText(120),
  emergencyRelationship: optionalText(60),
  emergencyPhone: optionalPhone,
  gender: z.enum(['female', 'male'], 'Choose from the list.').nullable().default(null),
  maritalStatus: z.enum(['single', 'married', 'divorced', 'widowed'], 'Choose from the list.').nullable().default(null),
  fatherName: optionalText(120),
  motherName: optionalText(120),
  permanentAddress: z.string().trim().max(200, 'At most 200 characters.').default(''),
  linkedinUrl: optionalText(200),
  xUrl: optionalText(200),
  facebookUrl: optionalText(200),
  websiteUrl: optionalText(200),
});
export type ProfileInput = z.infer<typeof profileInput>;

// Employment and contract (P3) --------------------------------------------

export const CONTRACT_TYPES = ['permanent', 'fixed_term', 'probation', 'casual', 'intern', 'consultant'] as const;
export type ContractTypeValue = (typeof CONTRACT_TYPES)[number];

const longText = (max: number) => z.string().trim().max(max, `At most ${max} characters.`).default('');

/** HR's part of the record. Date order is checked in the service. */
export const employeeContract = z.object({
  contractType: z.enum(CONTRACT_TYPES, 'Choose a contract type from the list.'),
  contractEndsOn: optionalDate,
  probationEndsOn: optionalDate,
  workLocation: longText(80),
  qualification: longText(200),
  workExperience: longText(500),
  hrNotes: longText(1000),
});
export type EmployeeContract = z.infer<typeof employeeContract>;

/** Bank, tax and pay. Salary is refused by the service while the policy switch is off. */
export const employeePay = z.object({
  bankName: longText(80),
  bankBranch: longText(80),
  accountName: longText(120),
  accountNumber: z
    .string()
    .trim()
    .max(40, 'At most 40 characters.')
    .default('')
    .refine((v) => v === '' || /^[0-9A-Za-z -]+$/.test(v), 'Digits, letters, spaces and dashes only.'),
  payGrade: longText(40),
  basicSalary: z
    .string()
    .trim()
    .default('')
    .refine((v) => v === '' || /^\d{1,10}(\.\d{1,2})?$/.test(v), 'An amount like 850 or 850.50 (no commas).')
    .transform((v) => (v === '' ? null : v)),
  salaryCurrency: z.enum(['USD', 'LRD'], 'Choose US$ or L$.').default('USD'),
  socialSecurityNo: longText(40),
  taxId: longText(40),
});
export type EmployeePayInput = z.infer<typeof employeePay>;

export const DOCUMENT_TYPES = ['cv', 'id_document', 'contract', 'appointment_letter', 'certificate', 'resignation_letter', 'other'] as const;
export type DocumentTypeValue = (typeof DOCUMENT_TYPES)[number];

/** Types a person may upload to their own record. */
export const SELF_DOCUMENT_TYPES: ReadonlyArray<DocumentTypeValue> = ['cv', 'id_document'];

/** The upload's details travel in the query string; the body is the file. */
export const documentUploadQuery = z.object({
  type: z.enum(DOCUMENT_TYPES, 'Choose a document type.'),
  title: requiredText(120, 'Give the document a title.'),
});
