/**
 * Policy values, checked against the shape the code reading them expects.
 * Ported from Palm Nova's config/tests_policy_values.py and config/tests.py.
 *
 * Found on Palm Nova's live system: the lateness grace period (a number of
 * minutes) had been given "8:30", and lateness was silently switched off for
 * the whole company. Failing open is right; failing open silently is not.
 */
import { describe, expect, it } from 'vitest';
import {
  absenceEmailMinutes,
  checkPolicyValue,
  halfDayMinutes,
  workdayEndMinutes,
  latenessPolicy,
  policySwitch,
  POLICY_DRAFTS,
  readPolicy,
  requisitionThreshold,
  restDays,
  type PolicyKey,
} from '../src/settings/policy';

const ok = (key: PolicyKey, value: string) => checkPolicyValue(key, value).ok;
const message = (key: PolicyKey, value: string) => {
  const r = checkPolicyValue(key, value);
  return r.ok ? '' : r.message;
};

describe('grace minutes (the one that bit)', () => {
  it('refuses a time in the grace period, and says why', () => {
    const said = message('attendance_late_after_minutes', '8:30');
    expect(said).toContain('MINUTES');
    expect(said).toContain('switches lateness off');
  });

  it('takes minutes', () => {
    expect(ok('attendance_late_after_minutes', '30')).toBe(true);
    expect(ok('attendance_late_after_minutes', '0')).toBe(true);
  });

  it('refuses an absurd grace period', () => {
    expect(ok('attendance_late_after_minutes', '-5')).toBe(false);
    expect(ok('attendance_late_after_minutes', 'abc')).toBe(false);
    expect(ok('attendance_late_after_minutes', '601')).toBe(false);
  });
});

describe('the rest of the values', () => {
  it('the workday start is a time', () => {
    expect(ok('attendance_workday_start', '08:00')).toBe(true);
    expect(checkPolicyValue('attendance_workday_start', '8:00')).toEqual({ ok: true, value: '08:00' });
    expect(ok('attendance_workday_start', '800')).toBe(false);
    expect(ok('attendance_workday_start', '25:00')).toBe(false);
  });

  it('refuses a geofence tighter than a phone can place itself', () => {
    expect(message('attendance_geofence_radius_m', '20')).toContain('tighter than most phones');
    expect(ok('attendance_geofence_radius_m', '180')).toBe(true);
  });

  it('coordinates have to be coordinates', () => {
    expect(ok('attendance_office_latitude', '6.253964')).toBe(true);
    expect(ok('attendance_office_latitude', '999')).toBe(false);
    expect(ok('attendance_office_longitude', 'east')).toBe(false);
  });

  it('every day cannot be a rest day, and there must be one', () => {
    expect(ok('leave_rest_days', '6')).toBe(true);
    expect(checkPolicyValue('leave_rest_days', '6, 5, 6')).toEqual({ ok: true, value: '5,6' });
    expect(ok('leave_rest_days', '0,1,2,3,4,5,6')).toBe(false);
    expect(ok('leave_rest_days', '')).toBe(false);
    expect(ok('leave_rest_days', 'Sunday')).toBe(false);
  });

  it('a tracked-from date is a real date', () => {
    expect(ok('leave_tracked_from', '2026-10-13')).toBe(true);
    expect(ok('leave_tracked_from', '13/10/2026')).toBe(false);
    expect(ok('leave_tracked_from', '2026-02-30')).toBe(false);
  });

  it('the threshold is an amount (money is never a float)', () => {
    expect(checkPolicyValue('requisition_approval_threshold', '5000')).toEqual({ ok: true, value: '5000' });
    expect(ok('requisition_approval_threshold', '5000.50')).toBe(true);
    expect(ok('requisition_approval_threshold', '5,000')).toBe(false);
    expect(ok('requisition_approval_threshold', '-1')).toBe(false);
  });
});

describe('readers fail open, but say so', () => {
  it('a missing value is reported as not set, never a made-up default', () => {
    expect(readPolicy('requisition_approval_threshold', null)).toEqual({ ok: false, reason: 'not_set', raw: null });
    expect(requisitionThreshold(undefined)).toBeNull();
    expect(restDays('')).toBeNull();
  });

  it('lateness is judged when the policy reads', () => {
    expect(latenessPolicy('08:00', '15')).toEqual({ judged: true, startMinutes: 480, graceMinutes: 15, lateFrom: '08:15' });
  });

  it('an unreadable policy turns lateness off and names the value', () => {
    expect(latenessPolicy('07:00', '8:30')).toEqual({ judged: false, problem: 'late_after_minutes', reason: 'invalid' });
    expect(latenessPolicy(null, '15')).toEqual({ judged: false, problem: 'workday_start', reason: 'not_set' });
  });

  it('reads the working week as weekday numbers, Monday 0', () => {
    expect(restDays('6')).toEqual([6]);
  });
});

describe('day-one drafts', () => {
  it('are all valid, and Sunday is the only rest day (Monday to Saturday are full days)', () => {
    for (const draft of POLICY_DRAFTS) expect(ok(draft.key, draft.value)).toBe(true);
    expect(POLICY_DRAFTS.find((d) => d.key === 'leave_rest_days')?.value).toBe('6');
  });
});

describe('P3 switches', () => {
  it('accepts on and off only, and reads anything else as off', () => {
    expect(checkPolicyValue('attendance_one_phone', 'ON')).toEqual({ ok: true, value: 'on' });
    expect(ok('hr_salary_fields_enabled', 'yes')).toBe(false);
    expect(policySwitch('hr_salary_fields_enabled', 'on')).toBe(true);
    expect(policySwitch('hr_salary_fields_enabled', 'yes')).toBe(false);
    expect(policySwitch('attendance_one_phone', null)).toBe(false);
  });

  it('takes "off" or a time for the absence email', () => {
    expect(checkPolicyValue('attendance_absence_email_at', '9:30')).toEqual({ ok: true, value: '09:30' });
    expect(checkPolicyValue('attendance_absence_email_at', 'Off')).toEqual({ ok: true, value: 'off' });
    expect(ok('attendance_absence_email_at', 'ten')).toBe(false);
    expect(absenceEmailMinutes('10:00')).toBe(600);
    expect(absenceEmailMinutes('off')).toBeNull();
    expect(absenceEmailMinutes(null)).toBeNull();
  });

  it('seeds all three switched off, as drafts', () => {
    const drafts = Object.fromEntries(POLICY_DRAFTS.map((d) => [d.key, d.value]));
    expect(drafts).toMatchObject({ hr_salary_fields_enabled: 'off', attendance_one_phone: 'off', attendance_absence_email_at: 'off' });
  });
});

describe('day rules (P3c)', () => {
  it('takes "off" or a time for the workday end', () => {
    expect(checkPolicyValue('attendance_workday_end', '5:30')).toEqual({ ok: true, value: '05:30' });
    expect(workdayEndMinutes('17:00')).toBe(1020);
    expect(workdayEndMinutes('off')).toBeNull();
    expect(workdayEndMinutes('late')).toBeNull();
  });

  it('takes "off" or 0.5 to 12 hours for a half day', () => {
    expect(checkPolicyValue('attendance_half_day_hours', '4')).toEqual({ ok: true, value: '4' });
    expect(checkPolicyValue('attendance_half_day_hours', '4.5')).toEqual({ ok: true, value: '4.5' });
    expect(ok('attendance_half_day_hours', '13')).toBe(false);
    expect(ok('attendance_half_day_hours', '4:00')).toBe(false);
    expect(halfDayMinutes('4.5')).toBe(270);
    expect(halfDayMinutes('off')).toBeNull();
  });

  it('seeds both as drafts: 17:00 and 4 hours', () => {
    const drafts = Object.fromEntries(POLICY_DRAFTS.map((d) => [d.key, d.value]));
    expect(drafts).toMatchObject({ attendance_workday_end: '17:00', attendance_half_day_hours: '4' });
  });
});
