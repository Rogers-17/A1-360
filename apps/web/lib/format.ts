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
