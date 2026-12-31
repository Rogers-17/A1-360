import type { LatenessPolicy } from '../settings/policy';
import { dayOf, minuteOfDay, weekdayOf } from './time';

/**
 * How a person's day reads, worked out from their scans and approved
 * corrections every time it is asked for. Nothing here is stored, so there
 * is no day table to fall out of step (Palm Nova rebuilt one by date from a
 * partial window and wiped the day before). Pure functions: unit tested.
 */

export type ScanKindValue = 'in' | 'out';
export type CorrectionTypeValue = 'add_in' | 'add_out' | 'change_time' | 'void_scan' | 'half_day' | 'leave_paid' | 'leave_unpaid' | 'off_site' | 'excused';
export type DayMark = 'half_day' | 'leave_paid' | 'leave_unpaid' | 'off_site' | 'excused';
export const DAY_MARKS: ReadonlyArray<DayMark> = ['half_day', 'leave_paid', 'leave_unpaid', 'off_site', 'excused'];

/** An accepted scan. */
export type ScanFact = { id: number; kind: ScanKindValue; at: Date };
/** An approved correction. */
export type CorrectionFact = { id: number; type: CorrectionTypeValue; day: string; scanId: number | null; newTime: Date | null; decidedAt: Date; replacesId?: number | null };

/** A check-in or check-out as it counts. Added ones carry the correction's id instead of a scan's. */
export type EffectiveEvent = { kind: ScanKindValue; at: Date; scanId: number | null; corrected: boolean; correctionId?: number };

export type DayStatus =
  | 'present'
  | 'late'
  | 'half_day'
  | 'absent'
  | 'not_in_yet'
  | 'leave_paid'
  | 'leave_unpaid'
  | 'off_site'
  | 'excused'
  | 'holiday'
  | 'rest'
  | 'not_employed'
  | 'upcoming';

export type DaySummary = {
  day: string;
  status: DayStatus;
  firstIn: string | null;
  lastOut: string | null;
  minutes: number;
  /** The first check-in was late (also on a half day). */
  late: boolean;
  /** Checked out before the workday end, on a working day. */
  leftEarly: boolean;
  /** Checked in and not out yet, today. */
  stillIn: boolean;
  /** An earlier day left without a check-out: needs a correction. */
  noCheckOut: boolean;
  workedOnLeave: boolean;
  holidayName: string | null;
  corrections: number;
};

export type DayContext = {
  today: string;
  /** Monday 0 … Sunday 6; null when the policy is not set (then no day is a rest day). */
  restDays: number[] | null;
  holidays: ReadonlyMap<string, string>;
  lateness: LatenessPolicy;
  /** "Left early" before this minute of the day; null when not judged. */
  workdayEndMinutes: number | null;
  /** Fewer minutes worked than this (after checking out) is a half day; null when off. */
  halfDayMinutes: number | null;
  employedFrom: string;
  /** The last day employed, or null while employed. */
  employedUntil: string | null;
};

/** Scans as corrected: voided ones dropped, changed times applied, added ones in (unless a later one replaced them). */
export function effectiveEvents(scans: ReadonlyArray<ScanFact>, corrections: ReadonlyArray<CorrectionFact>): EffectiveEvent[] {
  const replaced = new Set(corrections.map((c) => c.replacesId).filter((id): id is number => typeof id === 'number'));
  const ordered = [...corrections].filter((c) => !replaced.has(c.id)).sort((a, b) => a.decidedAt.getTime() - b.decidedAt.getTime() || a.id - b.id);
  const voided = new Set<number>();
  const moved = new Map<number, Date>();
  const added: EffectiveEvent[] = [];
  for (const c of ordered) {
    if (c.type === 'void_scan' && c.scanId !== null) voided.add(c.scanId);
    else if (c.type === 'change_time' && c.scanId !== null && c.newTime) moved.set(c.scanId, c.newTime);
    else if ((c.type === 'add_in' || c.type === 'add_out') && c.newTime) added.push({ kind: c.type === 'add_in' ? 'in' : 'out', at: c.newTime, scanId: null, corrected: true, correctionId: c.id });
  }
  const events: EffectiveEvent[] = scans
    .filter((s) => !voided.has(s.id))
    .map((s) => ({ kind: s.kind, at: moved.get(s.id) ?? s.at, scanId: s.id, corrected: moved.has(s.id) }));
  return [...events, ...added].sort((a, b) => a.at.getTime() - b.at.getTime());
}

/** The latest approved mark for each day (leave, off-site, excused). */
export function dayMarks(corrections: ReadonlyArray<CorrectionFact>): Map<string, DayMark> {
  const out = new Map<string, DayMark>();
  const ordered = [...corrections].sort((a, b) => a.decidedAt.getTime() - b.decidedAt.getTime() || a.id - b.id);
  for (const c of ordered) if ((DAY_MARKS as readonly string[]).includes(c.type)) out.set(c.day, c.type as DayMark);
  return out;
}

export const isWorkingDay = (day: string, ctx: Pick<DayContext, 'restDays' | 'holidays'>): boolean =>
  !ctx.holidays.has(day) && !(ctx.restDays ?? []).includes(weekdayOf(day));

/** Pairs in → out in order. A second "in" while one is open and a stray "out" add nothing. */
function pairUp(events: ReadonlyArray<EffectiveEvent>): { minutes: number; open: boolean } {
  let openAt: Date | null = null;
  let ms = 0;
  for (const e of events) {
    if (e.kind === 'in') openAt ??= e.at;
    else if (openAt) {
      ms += e.at.getTime() - openAt.getTime();
      openAt = null;
    }
  }
  return { minutes: Math.floor(ms / 60_000), open: openAt !== null };
}

/** Is a first check-in at this time late? Judged to the minute: 08:15 is on time, 08:16 late (start 08:00, 15 minutes' grace). */
export function isLate(firstIn: Date, lateness: LatenessPolicy): boolean {
  return lateness.judged && minuteOfDay(firstIn) > lateness.startMinutes + lateness.graceMinutes;
}

/** One day for one person. `events` are that day's effective events. */
export function summariseDay(day: string, events: ReadonlyArray<EffectiveEvent>, mark: DayMark | undefined, corrections: number, ctx: DayContext): DaySummary {
  const firstInEvent = events.find((e) => e.kind === 'in') ?? null;
  const lastOutEvent = [...events].reverse().find((e) => e.kind === 'out') ?? null;
  const { minutes, open } = pairUp(events);
  const base: DaySummary = {
    day,
    status: 'absent',
    firstIn: firstInEvent?.at.toISOString() ?? null,
    lastOut: lastOutEvent?.at.toISOString() ?? null,
    minutes,
    late: false,
    leftEarly: false,
    stillIn: open && day === ctx.today,
    noCheckOut: open && day < ctx.today,
    workedOnLeave: false,
    holidayName: ctx.holidays.get(day) ?? null,
    corrections,
  };
  const employed = day >= ctx.employedFrom && (ctx.employedUntil === null || day <= ctx.employedUntil);
  if (!employed) return { ...base, status: 'not_employed' };
  if (mark === 'leave_paid' || mark === 'leave_unpaid') return { ...base, status: mark, workedOnLeave: firstInEvent !== null };
  if (day > ctx.today) return { ...base, status: 'upcoming' };
  const working = isWorkingDay(day, ctx);
  const late = firstInEvent !== null && working && isLate(firstInEvent.at, ctx.lateness);
  // Judged only once the day's last scan is a check-out: a forgotten check-out is never an early leave or a half day.
  const checkedOut = lastOutEvent !== null && !open;
  const leftEarly = checkedOut && working && ctx.workdayEndMinutes !== null && minuteOfDay(lastOutEvent.at) < ctx.workdayEndMinutes;
  if (mark === 'half_day') return { ...base, status: 'half_day', late, leftEarly };
  if (firstInEvent) {
    const short = checkedOut && working && ctx.halfDayMinutes !== null && minutes < ctx.halfDayMinutes;
    return { ...base, status: short ? 'half_day' : late ? 'late' : 'present', late, leftEarly };
  }
  if (mark === 'off_site' || mark === 'excused') return { ...base, status: mark };
  if (ctx.holidays.has(day)) return { ...base, status: 'holiday' };
  if (!isWorkingDay(day, ctx)) return { ...base, status: 'rest' };
  if (day === ctx.today) return { ...base, status: 'not_in_yet' };
  return base;
}

/** Every day in `days` for one person. */
export function summariseDays(
  days: ReadonlyArray<string>,
  scans: ReadonlyArray<ScanFact>,
  corrections: ReadonlyArray<CorrectionFact>,
  ctx: DayContext,
): DaySummary[] {
  const byDay = new Map<string, EffectiveEvent[]>();
  for (const e of effectiveEvents(scans, corrections)) {
    const key = dayOf(e.at);
    let list = byDay.get(key);
    if (!list) byDay.set(key, (list = []));
    list.push(e);
  }
  const marks = dayMarks(corrections);
  const counts = new Map<string, number>();
  for (const c of corrections) counts.set(c.day, (counts.get(c.day) ?? 0) + 1);
  return days.map((day) => summariseDay(day, byDay.get(day) ?? [], marks.get(day), counts.get(day) ?? 0, ctx));
}

/** Is the person checked in right now? (Today's last effective event is an "in".) */
export function isCheckedIn(todayEvents: ReadonlyArray<EffectiveEvent>): boolean {
  return pairUp(todayEvents).open;
}

/** Statuses that count as a day worked. */
export const WORKED: ReadonlyArray<DayStatus> = ['present', 'late', 'off_site'];

/** The month grid's one-letter codes. */
export const DAY_CODES: Record<DayStatus, string> = {
  present: 'P',
  late: 'P',
  half_day: '½',
  off_site: 'O',
  absent: 'A',
  not_in_yet: '',
  leave_paid: 'L',
  leave_unpaid: 'L',
  excused: 'E',
  holiday: 'H',
  rest: 'R',
  not_employed: '',
  upcoming: '',
};

export type MonthTotals = {
  present: number;
  absent: number;
  late: number;
  leavePaid: number;
  leaveUnpaid: number;
  workedOnLeave: number;
  minutes: number;
  /** Also counted as 0.5 in `present` (pay rule pending the CEO's written approval). */
  halfDays: number;
  leftEarly: number;
};

export function monthTotals(days: ReadonlyArray<DaySummary>): MonthTotals {
  const t: MonthTotals = { present: 0, absent: 0, late: 0, leavePaid: 0, leaveUnpaid: 0, workedOnLeave: 0, minutes: 0, halfDays: 0, leftEarly: 0 };
  for (const d of days) {
    if (WORKED.includes(d.status)) t.present++;
    if (d.status === 'half_day') {
      // Half a day present; the other half is not absent.
      t.present += 0.5;
      t.halfDays++;
    }
    if (d.late) t.late++;
    if (d.leftEarly) t.leftEarly++;
    if (d.status === 'absent') t.absent++;
    if (d.status === 'leave_paid') t.leavePaid++;
    if (d.status === 'leave_unpaid') t.leaveUnpaid++;
    if (d.workedOnLeave) t.workedOnLeave++;
    // Paid leave is not counted as hours worked (Palm Nova's rule), unless they did work.
    t.minutes += d.minutes;
  }
  return t;
}
