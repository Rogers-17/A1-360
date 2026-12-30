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

export const employeeListQuery = listQuery.extend({
  departmentId: z.coerce.number().int().positive().optional(),
  inactive: z
    .enum(['0', '1'])
    .default('0')
    .transform((v) => v === '1'),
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
  employee: employeeFields.nullable().default(null),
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
  linkedinUrl: optionalText(200),
  xUrl: optionalText(200),
  facebookUrl: optionalText(200),
  websiteUrl: optionalText(200),
});
export type ProfileInput = z.infer<typeof profileInput>;
