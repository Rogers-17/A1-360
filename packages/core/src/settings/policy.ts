/**
 * Policy values the business owns rather than the code: the workday start,
 * the late rule, the working week, the approval threshold, and (from P3/P11)
 * the office location and the date leave tracking began.
 *
 * Ported from Palm Nova's PolicySettingForm, with one checker per key. Palm
 * Nova had the checkers but its Policy screen saved raw text without them, so
 * the bug they were written for ("8:30" in the grace-minutes field switching
 * lateness off for the whole company) could still happen. Here every save goes
 * through checkPolicyValue().
 *
 * Readers fail open, but say so: a missing or unreadable value is reported as
 * not set or invalid, never replaced by a made-up default. A missing policy
 * must not mark a workforce late, and the screen must say nobody is being
 * judged.
 */

export const POLICY_KEYS = [
  'attendance_workday_start',
  'attendance_late_after_minutes',
  'leave_rest_days',
  'requisition_approval_threshold',
  'attendance_office_latitude',
  'attendance_office_longitude',
  'attendance_geofence_radius_m',
  'leave_tracked_from',
  // P3
  'hr_salary_fields_enabled',
  'attendance_one_phone',
  'attendance_absence_email_at',
  // P3c
  'attendance_workday_end',
  'attendance_half_day_hours',
] as const;

export type PolicyKey = (typeof POLICY_KEYS)[number];

export type PolicyGroup = 'attendance' | 'working_week' | 'approvals' | 'office_location' | 'leave' | 'people';

export type PolicyDefinition = {
  key: PolicyKey;
  group: PolicyGroup;
  label: string;
  description: string;
  /** Shown and edited on the Settings → Policy screen (the others come with P3/P11 screens). */
  onPolicyScreen: boolean;
  /** Returns the stored form of the value, or throws PolicyValueError with a message for the person. */
  normalise: (raw: string) => string;
  /** A fixed list of values, shown as a select. */
  choices?: ReadonlyArray<{ value: string; label: string }>;
};

export class PolicyValueError extends Error {}

const fail = (message: string): never => {
  throw new PolicyValueError(message);
};

function asInt(value: string, low: number, high: number, message: string): number {
  if (!/^-?\d+$/.test(value)) fail(message);
  const n = Number(value);
  if (n < low || n > high) fail(message);
  return n;
}

function asNumber(value: string, low: number, high: number, message: string): number {
  if (!/^-?\d+(\.\d+)?$/.test(value)) fail(message);
  const n = Number(value);
  if (n < low || n > high) fail(message);
  return n;
}

/** "8:00" / "08:00" → "08:00". */
export function normaliseTimeOfDay(value: string, message: string): string {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!match) return fail(message);
  const hour = asInt(match[1]!, 0, 23, message);
  const minute = asInt(match[2]!, 0, 59, message);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

const ON_OFF = [
  { value: 'off', label: 'Off' },
  { value: 'on', label: 'On' },
] as const;

function onOff(value: string): string {
  const v = value.toLowerCase();
  if (v !== 'on' && v !== 'off') fail('Choose on or off.');
  return v;
}

/** Weekday numbers as Palm Nova stores them: Monday 0 … Sunday 6. */
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;

export const POLICIES: Record<PolicyKey, PolicyDefinition> = {
  attendance_workday_start: {
    key: 'attendance_workday_start',
    group: 'attendance',
    label: 'Workday starts at',
    description: 'Standard start of the working day.',
    onPolicyScreen: true,
    normalise: (v) => normaliseTimeOfDay(v, 'The workday start is a time of day, like 08:00.'),
  },
  attendance_late_after_minutes: {
    key: 'attendance_late_after_minutes',
    group: 'attendance',
    label: 'Late after (minutes)',
    description: 'Grace period in minutes before a clock-in counts as late.',
    onPolicyScreen: true,
    normalise: (v) => {
      if (v.includes(':')) {
        fail(
          'This is a number of MINUTES, not a time. For a workday starting at 08:00 with half an hour of grace, ' +
            'enter 30, not 08:30. A time here switches lateness off entirely.',
        );
      }
      return String(asInt(v, 0, 600, 'Minutes of grace, between 0 and 600.'));
    },
  },
  leave_rest_days: {
    key: 'leave_rest_days',
    group: 'working_week',
    label: 'Rest days',
    description: 'Days nobody is expected at work. Used for attendance and for counting leave days.',
    onPolicyScreen: true,
    normalise: (v) => {
      const parts = v
        .split(',')
        .map((p) => p.trim())
        .filter(Boolean);
      if (parts.length === 0) fail('Pick at least one rest day. With none, every day would count as a working day.');
      const days = parts.map((p) => asInt(p, 0, 6, 'Weekday numbers from 0 (Monday) to 6 (Sunday).'));
      const unique = [...new Set(days)].sort((a, b) => a - b);
      if (unique.length === 7) {
        fail('Every day can’t be a rest day: every leave request would then be zero days long.');
      }
      return unique.join(',');
    },
  },
  requisition_approval_threshold: {
    key: 'requisition_approval_threshold',
    group: 'approvals',
    label: 'Requisitions need executive approval above (US$)',
    description: 'Material requisitions above this amount need executive approval.',
    onPolicyScreen: true,
    normalise: (v) => {
      if (!/^\d{1,12}(\.\d{1,2})?$/.test(v)) fail('An amount in US$, like 5000 or 5000.50 (no commas).');
      return v.replace(/^0+(?=\d)/, '');
    },
  },
  attendance_office_latitude: {
    key: 'attendance_office_latitude',
    group: 'office_location',
    label: 'Office latitude',
    description: 'Where the office is (set in HR → Where people clock).',
    onPolicyScreen: false,
    normalise: (v) => String(asNumber(v, -90, 90, 'A latitude between -90 and 90.')),
  },
  attendance_office_longitude: {
    key: 'attendance_office_longitude',
    group: 'office_location',
    label: 'Office longitude',
    description: 'Where the office is (set in HR → Where people clock).',
    onPolicyScreen: false,
    normalise: (v) => String(asNumber(v, -180, 180, 'A longitude between -180 and 180.')),
  },
  attendance_geofence_radius_m: {
    key: 'attendance_geofence_radius_m',
    group: 'office_location',
    label: 'Counts as at the office within (metres)',
    description: 'How far from the office still counts as being there.',
    onPolicyScreen: false,
    normalise: (v) => {
      const radius = asInt(v, 5, 5000, 'Metres, between 5 and 5000.');
      if (radius < 50) {
        fail(
          `${radius} m is tighter than most phones can place themselves. A fix is routinely 20–50 m out, so staff ` +
            'standing at the office will be refused. 150–200 m covers a yard and parking.',
        );
      }
      return String(radius);
    },
  },
  leave_tracked_from: {
    key: 'leave_tracked_from',
    group: 'leave',
    label: 'Leave tracked from',
    description: 'Leave taken before this date is outside the system; the balance screens say so.',
    onPolicyScreen: false,
    normalise: (v) => {
      const message = 'A date, written 2026-10-13.';
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) fail(message);
      const date = new Date(`${v}T00:00:00Z`);
      if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== v) fail(message);
      return v;
    },
  },
  hr_salary_fields_enabled: {
    key: 'hr_salary_fields_enabled',
    group: 'people',
    label: 'Record salaries on the staff record',
    description:
      'Off: HR records bank and tax details only. On: HR can also record pay grade and basic salary. Recording pay is the CEO’s decision.',
    onPolicyScreen: true,
    choices: ON_OFF,
    normalise: onOff,
  },
  attendance_one_phone: {
    key: 'attendance_one_phone',
    group: 'attendance',
    label: 'Tie each account to one phone',
    description:
      'On: staff check in only from the phone they first used; HR moves the tie when someone changes phone. Either way, one phone cannot check in two people on the same day.',
    onPolicyScreen: true,
    choices: ON_OFF,
    normalise: onOff,
  },
  attendance_absence_email_at: {
    key: 'attendance_absence_email_at',
    group: 'attendance',
    label: 'Email supervisors about absences at',
    description: 'On working days at this time, each supervisor gets a list of their people who have not checked in. "off" sends nothing.',
    onPolicyScreen: true,
    normalise: (v) => (v.toLowerCase() === 'off' ? 'off' : normaliseTimeOfDay(v, 'Write off, or a time of day like 10:00.')),
  },
  attendance_workday_end: {
    key: 'attendance_workday_end',
    group: 'attendance',
    label: 'Workday ends at',
    description: 'Checking out before this time on a working day shows as "Left early". "off" turns the flag off.',
    onPolicyScreen: true,
    normalise: (v) => (v.toLowerCase() === 'off' ? 'off' : normaliseTimeOfDay(v, 'Write off, or a time of day like 17:00.')),
  },
  attendance_half_day_hours: {
    key: 'attendance_half_day_hours',
    group: 'attendance',
    label: 'Half day when fewer hours than',
    description:
      'A working day with fewer hours than this, once the person has checked out, counts as a half day. A half day counts as 0.5 days present in the payroll export (a pay rule: needs the CEO’s written approval). "off" turns the automatic rule off; HR and supervisors can still mark a half day.',
    onPolicyScreen: true,
    normalise: (v) => (v.toLowerCase() === 'off' ? 'off' : String(asNumber(v, 0.5, 12, 'Write off, or a number of hours between 0.5 and 12, like 4.'))),
  },
};

export function isPolicyKey(value: string): value is PolicyKey {
  return (POLICY_KEYS as readonly string[]).includes(value);
}

/** Checks one value against the rules for its key. */
export function checkPolicyValue(
  key: PolicyKey,
  raw: string,
): { ok: true; value: string } | { ok: false; message: string } {
  try {
    return { ok: true, value: POLICIES[key].normalise(raw.trim()) };
  } catch (error) {
    if (error instanceof PolicyValueError) return { ok: false, message: error.message };
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Readers. Everything that uses a policy value reads it through these.
// ---------------------------------------------------------------------------

export type PolicyRead<T> = { ok: true; value: T } | { ok: false; reason: 'not_set' | 'invalid'; raw: string | null };

export function readPolicy(key: PolicyKey, raw: string | null | undefined): PolicyRead<string> {
  if (raw === null || raw === undefined || raw.trim() === '') return { ok: false, reason: 'not_set', raw: null };
  const checked = checkPolicyValue(key, raw);
  return checked.ok ? { ok: true, value: checked.value } : { ok: false, reason: 'invalid', raw };
}

export type LatenessPolicy =
  | { judged: true; startMinutes: number; graceMinutes: number; lateFrom: string }
  | { judged: false; problem: 'workday_start' | 'late_after_minutes'; reason: 'not_set' | 'invalid' };

/**
 * When a clock-in counts as late. Unreadable values turn lateness off and
 * say which value is the problem (Palm Nova's lateness_is_judged, made visible).
 */
export function latenessPolicy(workdayStart: string | null | undefined, lateAfterMinutes: string | null | undefined): LatenessPolicy {
  const start = readPolicy('attendance_workday_start', workdayStart);
  if (!start.ok) return { judged: false, problem: 'workday_start', reason: start.reason };
  const grace = readPolicy('attendance_late_after_minutes', lateAfterMinutes);
  if (!grace.ok) return { judged: false, problem: 'late_after_minutes', reason: grace.reason };
  const [h, m] = start.value.split(':').map(Number) as [number, number];
  const startMinutes = h * 60 + m;
  const graceMinutes = Number(grace.value);
  const from = startMinutes + graceMinutes;
  const lateFrom = `${String(Math.floor(from / 60) % 24).padStart(2, '0')}:${String(from % 60).padStart(2, '0')}`;
  return { judged: true, startMinutes, graceMinutes, lateFrom };
}

/** Rest days as weekday numbers (Monday 0), or null when not set or unreadable. */
export function restDays(raw: string | null | undefined): number[] | null {
  const read = readPolicy('leave_rest_days', raw);
  return read.ok ? read.value.split(',').map(Number) : null;
}

/** An on/off policy; anything unreadable counts as off (fail closed for switches that widen what is recorded or enforced). */
export function policySwitch(key: 'hr_salary_fields_enabled' | 'attendance_one_phone', raw: string | null | undefined): boolean {
  const read = readPolicy(key, raw);
  return read.ok && read.value === 'on';
}

/** Minutes after midnight to send the absence email, or null when off or unreadable. */
export function absenceEmailMinutes(raw: string | null | undefined): number | null {
  const read = readPolicy('attendance_absence_email_at', raw);
  if (!read.ok || read.value === 'off') return null;
  const [h, m] = read.value.split(':').map(Number) as [number, number];
  return h * 60 + m;
}

/** "Left early" before this many minutes after midnight, or null when off or unreadable. */
export function workdayEndMinutes(raw: string | null | undefined): number | null {
  const read = readPolicy('attendance_workday_end', raw);
  if (!read.ok || read.value === 'off') return null;
  const [h, m] = read.value.split(':').map(Number) as [number, number];
  return h * 60 + m;
}

/** A day under this many minutes worked is a half day; null when off or unreadable. */
export function halfDayMinutes(raw: string | null | undefined): number | null {
  const read = readPolicy('attendance_half_day_hours', raw);
  if (!read.ok || read.value === 'off') return null;
  return Math.round(Number(read.value) * 60);
}

/** The threshold as a decimal string (money is never a float), or null. */
export function requisitionThreshold(raw: string | null | undefined): string | null {
  const read = readPolicy('requisition_approval_threshold', raw);
  return read.ok ? read.value : null;
}

/** Drafts seeded on day one (scope doc). Each needs the CEO's written OK. */
export const POLICY_DRAFTS: ReadonlyArray<{ key: PolicyKey; value: string }> = [
  { key: 'attendance_workday_start', value: '08:00' },
  { key: 'attendance_late_after_minutes', value: '15' },
  // Monday to Saturday are full working days; Sunday is the rest day (Rogers, 30 Dec 2026).
  { key: 'leave_rest_days', value: '6' },
  { key: 'requisition_approval_threshold', value: '5000' },
  // P3 (Rogers, 30 Dec 2026): all start off until the CEO decides.
  { key: 'hr_salary_fields_enabled', value: 'off' },
  { key: 'attendance_one_phone', value: 'off' },
  { key: 'attendance_absence_email_at', value: 'off' },
  // P3c (Rogers, 31 Dec 2026): drafts until the CEO decides; the half-day payroll count is a pay rule.
  { key: 'attendance_workday_end', value: '17:00' },
  { key: 'attendance_half_day_hours', value: '4' },
];
