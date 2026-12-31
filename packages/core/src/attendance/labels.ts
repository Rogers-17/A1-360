/** Correction choices and their wording. No dependencies, so the web app's browser code can import it. */

export const CORRECTION_REASONS = {
  forgot_in: 'Forgot to check in',
  forgot_out: 'Forgot to check out',
  phone_problem: 'Phone problem',
  screen_down: 'Door screen not working',
  off_site: 'Working off-site',
  scanned_by_mistake: 'Scanned by mistake',
  on_leave: 'On leave',
  half_day_agreed: 'Half day agreed with the supervisor',
  other: 'Other (say what in the note)',
} as const;
export type CorrectionReason = keyof typeof CORRECTION_REASONS;

export const CORRECTION_TYPES = ['add_in', 'add_out', 'change_time', 'void_scan', 'half_day', 'leave_paid', 'leave_unpaid', 'off_site', 'excused'] as const;

export const CORRECTION_TYPE_LABELS: Record<(typeof CORRECTION_TYPES)[number], string> = {
  add_in: 'Add a missing check-in',
  add_out: 'Add a missing check-out',
  change_time: 'Change a scan’s time',
  void_scan: 'Remove a scan made by mistake',
  half_day: 'Half day',
  leave_paid: 'On leave (paid)',
  leave_unpaid: 'On leave (unpaid)',
  off_site: 'Working off-site',
  excused: 'Excused absence',
};
