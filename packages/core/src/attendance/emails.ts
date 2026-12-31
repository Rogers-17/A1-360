import { z } from 'zod';

/**
 * The attendance email templates HR edits on Check-in codes (P3d Stage 5).
 * Plain text. Only the listed {{variables}} are filled in; anything else,
 * including a misspelt variable, is sent exactly as typed.
 */

export const EMAIL_KINDS = ['check_in', 'absence'] as const;
export type EmailKind = (typeof EMAIL_KINDS)[number];

/**
 * The check-in email goes to the person who signed in. The absence email is
 * the daily list to supervisors and HR, so {{name}} is the person it goes to
 * and the list of people is always added under the body.
 */
export const EMAIL_VARIABLES: Record<EmailKind, readonly string[]> = {
  check_in: ['name', 'staff_id', 'date', 'time', 'status'],
  absence: ['name', 'date'],
};

export const EMAIL_DEFAULTS: Record<EmailKind, { subject: string; body: string }> = {
  check_in: {
    subject: 'Signed in {{date}} at {{time}}',
    body: [
      'Hello {{name}},',
      '',
      'You signed in on {{date}} at {{time}} ({{status}}).',
      'Staff ID: {{staff_id}}',
      '',
      'If this was not you, tell HR straight away.',
    ].join('\n'),
  },
  absence: {
    subject: 'Not checked in yet today ({{date}})',
    body: [
      'Hello {{name}},',
      '',
      'These people had not checked in by now today, {{date}}, and have no holiday or leave recorded:',
    ].join('\n'),
  },
};

/** Fills in the kind's variables. Unknown or misspelt ones stay as typed. */
export function renderTemplate(kind: EmailKind, text: string, values: Record<string, string>): string {
  const allowed = EMAIL_VARIABLES[kind];
  return text.replace(/\{\{([a-z_]+)\}\}/g, (match, key: string) => (allowed.includes(key) && key in values ? values[key]! : match));
}

export const emailKindParam = z.enum(EMAIL_KINDS);

export const attendanceEmailInput = z.object({
  /** Only the check-in email has its own switch; the absence email's on/off is its send time. */
  enabled: z.boolean().default(false),
  subject: z
    .string('Give the subject.')
    .trim()
    .min(3, 'Give the subject.')
    .max(150, 'At most 150 characters.')
    .refine((s) => !/[\r\n]/.test(s), 'Keep the subject on one line.'),
  body: z.string('Write the message.').trim().min(10, 'Write the message.').max(4000, 'At most 4,000 characters.'),
});

export type AttendanceEmailInput = z.infer<typeof attendanceEmailInput>;
