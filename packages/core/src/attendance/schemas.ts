import { z } from 'zod';
import { isDay, isMonth } from './time';
import { CORRECTION_REASONS, CORRECTION_TYPES, type CorrectionReason } from './labels';
import { ROTATION_CHOICES } from './tokens';

/** Zod schemas for attendance (P3). Cross-record checks run in the services. */

const day = (message = 'Use a date like 2026-12-30.') => z.string(message).trim().refine(isDay, message);
const month = z.string().trim().refine(isMonth, 'Use a month like 2026-12.');
const time = z
  .string('Use a time like 08:05.')
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 08:05.');

export const checkInInput = z.object({
  code: z.string('Scan a check-in code.').trim().min(1, 'Scan a check-in code.').max(300, 'That is not a check-in code.'),
  // The phone's id for this attempt (a UUID), so a double tap records once.
  requestId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]{8,64}$/, 'Missing request id.'),
});

export const lateReasonInput = z.object({
  reason: z.string().trim().max(200, 'At most 200 characters.').default(''),
});

export const correctionInput = z
  .object({
    day: day(),
    type: z.enum(CORRECTION_TYPES, 'Choose what needs correcting.'),
    scanId: z.coerce.number().int().positive().nullable().default(null),
    time: z.union([time, z.literal('')]).default(''),
    reasonCode: z.enum(Object.keys(CORRECTION_REASONS) as [CorrectionReason, ...CorrectionReason[]], 'Choose a reason from the list.'),
    note: z.string().trim().max(500, 'At most 500 characters.').default(''),
  })
  .superRefine((v, ctx) => {
    const needsTime = v.type === 'add_in' || v.type === 'add_out' || v.type === 'change_time';
    const needsScan = v.type === 'change_time' || v.type === 'void_scan';
    if (needsTime && !v.time) ctx.addIssue({ code: 'custom', path: ['time'], message: 'Give the time.' });
    if (needsScan && !v.scanId) ctx.addIssue({ code: 'custom', path: ['scanId'], message: 'Choose the scan to correct.' });
    if (v.reasonCode === 'other' && v.note.length < 3) ctx.addIssue({ code: 'custom', path: ['note'], message: 'Say what happened.' });
  });
export type CorrectionInput = z.infer<typeof correctionInput>;

/**
 * My attendance → "Ask for a correction" (canvas MyAttendance): a day, the
 * correct clock-in and/or clock-out, a reason and details. The service turns
 * it into one or two corrections.
 */
export const dayCorrectionInput = z
  .object({
    day: day(),
    in: z.union([time, z.literal('')]).default(''),
    out: z.union([time, z.literal('')]).default(''),
    reasonCode: z.enum(Object.keys(CORRECTION_REASONS) as [CorrectionReason, ...CorrectionReason[]], 'Choose a reason.'),
    note: z.string().trim().max(500, 'At most 500 characters.').default(''),
  })
  .superRefine((v, ctx) => {
    if (v.in && v.out && v.out <= v.in) ctx.addIssue({ code: 'custom', path: ['out'], message: 'The clock-out must be after the clock-in.' });
    if (v.reasonCode === 'other' && v.note.length < 3) ctx.addIssue({ code: 'custom', path: ['note'], message: 'Tell HR what happened.' });
  });
export type DayCorrectionInput = z.infer<typeof dayCorrectionInput>;

/** HR → Attendance: a person's day, signed in or out by hand (or its times changed). */
export const directDayCorrectionInput = z.object({ employeeId: z.coerce.number().int().positive('Choose the person.') }).and(dayCorrectionInput);

/** A direct correction by someone who holds correct_attendance names the person. */
export const directCorrectionInput = z.object({ employeeId: z.coerce.number().int().positive('Choose the person.') }).and(correctionInput);

export const rejectInput = z.object({
  reason: z.string('Say why it was rejected.').trim().min(3, 'Say why it was rejected (3 to 300 characters).').max(300, 'At most 300 characters.'),
});

export const monthQuery = z.object({ month: month.optional() });

export const todayQuery = z.object({
  date: day().optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  status: z.enum(['in', 'late', 'absent', 'leave', 'out']).optional(),
});

export const monthGridQuery = z.object({
  month: month.optional(),
  departmentId: z.coerce.number().int().positive().optional(),
});

export const correctionListQuery = z.object({
  status: z.enum(['requested', 'approved', 'rejected']).default('requested'),
});

export const holidayInput = z.object({
  day: day(),
  name: z.string('Name the holiday.').trim().min(2, 'Name the holiday.').max(80, 'At most 80 characters.'),
});

export const holidayListQuery = z.object({ year: z.coerce.number().int().min(2000).max(2100).optional() });

const rotation = z.coerce
  .number()
  .int()
  .refine((n) => (ROTATION_CHOICES as readonly number[]).includes(n), 'Choose 15, 20, 30 or 60 seconds.');

export const SCREEN_MODES = ['door_code', 'staff_cards', 'both'] as const;
export const SCREEN_CAMERAS = ['front', 'back'] as const;

export const screenInput = z.object({
  name: z.string('Name the screen.').trim().min(2, 'Name the screen.').max(60, 'At most 60 characters.'),
  place: z.string('Say where it is.').trim().min(2, 'Say where it is.').max(80, 'At most 80 characters.'),
  rotationSeconds: rotation.default(20),
  /** Show the changing code, read staff cards, or both (P3d Stage 5). */
  mode: z.enum(SCREEN_MODES, 'Choose what the screen does.').default('door_code'),
  camera: z.enum(SCREEN_CAMERAS, 'Choose the camera.').default('front'),
});

export const screenUpdate = screenInput.extend({ isActive: z.boolean() });

export const pairInput = z.object({ token: z.string().trim().min(20).max(100) });

/** What a door tablet read from a staff card: the camera's QR text, or what a USB scanner typed. */
export const cardScanInput = z.object({ code: z.string('Scan a staff card.').trim().min(1, 'Scan a staff card.').max(300, 'That is not a staff card.') });

export const printedCodeInput = z.object({
  place: z.string('Say where the code will hang.').trim().min(2, 'Say where the code will hang.').max(80, 'At most 80 characters.'),
  validUntil: day('Give the last day the code works, like 2027-03-31.'),
});

export const stopInput = z.object({
  reason: z.string().trim().max(300, 'At most 300 characters.').default(''),
});
