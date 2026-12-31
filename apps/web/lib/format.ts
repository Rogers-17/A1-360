/** Display time zone for A-1 (stored values are UTC). */
export const TIME_ZONE = 'Africa/Monrovia';

export function formatDateTime(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: TIME_ZONE,
  }).format(new Date(iso));
}

export function roleLabel(roles: string[]): string {
  if (roles.length === 0) return 'No role';
  return roles.join(', ');
}

export function formatDate(day: string | null): string {
  if (!day) return '—';
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${day.slice(0, 10)}T00:00:00Z`));
}

/** "Jan 2019" (canvas HR, Started column). */
export function formatMonthYear(day: string | null): string {
  if (!day) return '—';
  return new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${day.slice(0, 10)}T00:00:00Z`));
}

/** Two letters for an avatar without a photo: first and last name. */
export function initials(name: string): string {
  const parts = name.replace(/[[\]]/g, '').trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? '?';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

/** A query string from the values that are set, for links that keep the current filters. */
export function queryString(values: Record<string, string | number | undefined | null>): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  const text = params.toString();
  return text ? `?${text}` : '';
}

/** One value from a page's search params (the first, when repeated). */
export const firstParam = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? '') : (value ?? ''));

/** Today's date in Monrovia, YYYY-MM-DD. */
export const todayInMonrovia = (now: Date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(now);

/** "Wednesday 30 December 2026" (canvas roll-call heading). */
const longDateFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
/** Built from its parts: some ICU versions put a comma after the weekday. */
export const longDate = (day: string) => {
  const parts = longDateFmt.formatToParts(new Date(`${day.slice(0, 10)}T00:00:00Z`));
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('weekday')} ${part('day')} ${part('month')} ${part('year')}`;
};

/** "Mon 28 Dec" (canvas corrections table). */
export const shortDay = (day: string) =>
  new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${day.slice(0, 10)}T00:00:00Z`));
