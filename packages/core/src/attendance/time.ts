/**
 * Days and times for attendance. A-1 works in Monrovia, which is UTC+0 all
 * year (no daylight saving since 1972), so a Monrovia calendar day is exactly
 * a UTC calendar day. Everything is stored in UTC; these helpers keep that
 * assumption in one place.
 */
export const ATTENDANCE_TIME_ZONE = 'Africa/Monrovia';

const DAY_MS = 86_400_000;

/** YYYY-MM-DD of an instant, in Monrovia. */
export const dayOf = (at: Date): string => at.toISOString().slice(0, 10);

/** Midnight at the start of a day, as an instant. */
export const startOfDay = (day: string): Date => new Date(`${day}T00:00:00.000Z`);

/** The day after. */
export const nextDay = (day: string): string => dayOf(new Date(startOfDay(day).getTime() + DAY_MS));

export const addDays = (day: string, n: number): string => dayOf(new Date(startOfDay(day).getTime() + n * DAY_MS));

/** Minutes after midnight, in Monrovia. */
export const minuteOfDay = (at: Date): number => at.getUTCHours() * 60 + at.getUTCMinutes();

/** "08:05", in Monrovia. */
export const timeOfDay = (at: Date): string => at.toISOString().slice(11, 16);

/** Weekday as policy stores it: Monday 0 … Sunday 6. */
export const weekdayOf = (day: string): number => (startOfDay(day).getUTCDay() + 6) % 7;

/** An instant from a day and "HH:MM" in Monrovia. */
export const atTime = (day: string, hhmm: string): Date => new Date(`${day}T${hhmm}:00.000Z`);

/** Every day of a month ("2026-12"), in order. */
export function daysOfMonth(month: string): string[] {
  const first = `${month}-01`;
  const out: string[] = [];
  for (let d = first; d.startsWith(month); d = nextDay(d)) out.push(d);
  return out;
}

/** "2026-12" of a day. */
export const monthOf = (day: string): string => day.slice(0, 7);

/** A real YYYY-MM-DD between 2000 and 2100. */
export function isDay(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = startOfDay(value);
  return !Number.isNaN(d.getTime()) && dayOf(d) === value && value >= '2000-01-01' && value <= '2100-12-31';
}

/** A real YYYY-MM between 2000 and 2100 (Palm Nova crashed on year 0). */
export const isMonth = (value: string): boolean => /^\d{4}-\d{2}$/.test(value) && isDay(`${value}-01`);
