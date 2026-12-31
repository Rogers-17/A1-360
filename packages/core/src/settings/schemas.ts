import { z } from 'zod';

/**
 * Zod schemas for every Settings input. The API parses with these; a failure
 * becomes a 400 with one message per field.
 */

/** Optional text: trimmed, length-limited, and stored as null when blank. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `At most ${max} characters.`)
    .default('')
    .transform((v) => (v === '' ? null : v));

const requiredText = (max: number, message: string) =>
  z.string(message).trim().min(1, message).max(max, `At most ${max} characters.`);

const position = z.coerce.number().int().min(0).max(10_000).optional();

export const companyInput = z.object({
  legalName: requiredText(120, 'Enter the company’s legal name.'),
  shortName: optionalText(60),
  address: optionalText(500),
  phone: optionalText(40),
  email: z
    .string()
    .trim()
    .max(191, 'At most 191 characters.')
    .default('')
    .refine((v) => v === '' || z.email().safeParse(v).success, 'Enter a valid email address, or leave it blank.')
    .transform((v) => (v === '' ? null : v)),
  taxNumber: optionalText(60),
  registrationNumber: optionalText(60),
});
export type CompanyInput = z.infer<typeof companyInput>;

export const policyInput = z.object({
  values: z.record(z.string().max(60), z.string().max(120, 'At most 120 characters.')),
  reason: z
    .string('Say why this policy is changing.')
    .trim()
    .min(3, 'Say why this policy is changing.')
    .max(300, 'At most 300 characters.'),
});
export type PolicyInput = z.infer<typeof policyInput>;

const serviceCode = z
  .string('Enter a short code.')
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{2,40}$/, '2 to 40 lowercase letters, numbers or underscores, like solar_install.');

export const serviceTypeCreate = z.object({
  code: serviceCode,
  name: requiredText(100, 'Enter the service name.'),
  description: optionalText(2000),
  position,
  isActive: z.boolean().default(true),
});
export type ServiceTypeCreate = z.infer<typeof serviceTypeCreate>;

/** The code can't change after creation: exports use it. */
export const serviceTypeUpdate = z.object({
  name: requiredText(100, 'Enter the service name.'),
  description: optionalText(2000),
  position,
  isActive: z.boolean(),
});
export type ServiceTypeUpdate = z.infer<typeof serviceTypeUpdate>;

export const ANSWER_TYPES = ['TEXT', 'LONG_TEXT', 'NUMBER', 'BOOLEAN', 'CHOICE'] as const;
export const RESPONDENTS = ['TECHNICIAN', 'CLIENT'] as const;

export const questionCreate = z
  .object({
    text: requiredText(300, 'Enter the question.'),
    helpText: optionalText(300),
    answerType: z.enum(ANSWER_TYPES, 'Choose an answer type.'),
    respondent: z.enum(RESPONDENTS, 'Choose who answers it.'),
    choices: z
      .array(z.string().trim().min(1).max(80, 'Each option: at most 80 characters.'))
      .max(20, 'At most 20 options.')
      .default([]),
    isRequired: z.boolean().default(true),
  })
  .transform((q) => ({ ...q, choices: q.answerType === 'CHOICE' ? [...new Set(q.choices)] : [] }))
  .refine((q) => q.answerType !== 'CHOICE' || q.choices.length > 0, {
    message: 'A choice question needs at least one option.',
    path: ['choices'],
  });
export type QuestionCreate = z.infer<typeof questionCreate>;

export const moveInput = z.object({ direction: z.enum(['up', 'down'], 'Choose up or down.') });

export const retireInput = z.object({ reason: optionalText(300) });

export const STATUS_KINDS = ['TICKET', 'PROJECT'] as const;

export const statusCreate = z.object({
  kind: z.enum(STATUS_KINDS, 'Choose tickets or projects.'),
  code: serviceCode,
  label: requiredText(60, 'Enter what people see.'),
  position,
  isDefault: z.boolean().default(false),
  isTerminal: z.boolean().default(false),
});
export type StatusCreate = z.infer<typeof statusCreate>;

/** Kind and code are fixed after creation. */
export const statusUpdate = z.object({
  label: requiredText(60, 'Enter what people see.'),
  position,
  isDefault: z.boolean(),
  isTerminal: z.boolean(),
  isActive: z.boolean(),
});
export type StatusUpdate = z.infer<typeof statusUpdate>;

export const numberingUpdate = z.object({
  prefix: z
    .string('Enter a prefix.')
    .trim()
    .toUpperCase()
    .regex(/^[A-Z][A-Z0-9]{1,5}$/, 'Use 2 to 6 capital letters or digits, starting with a letter, no spaces.'),
  includeYear: z.boolean(),
  digits: z.union([z.literal(3), z.literal(4), z.literal(5)], 'Choose 3, 4 or 5 digits.'),
  nextNumber: z.coerce.number('Type the next number.').int('Type a whole number.').min(1, 'At least 1.').max(99_999_999),
  resetsYearly: z.boolean(),
});
export type NumberingUpdate = z.infer<typeof numberingUpdate>;
