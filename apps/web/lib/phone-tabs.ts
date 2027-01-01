/**
 * The phone tab bar (Rogers, 1 Jan 2027): Home · Attendance · [QR check-in] ·
 * Me · Menu. Attendance and check-in only appear for people whose menu holds
 * them (the clock_in_out permission, resolved by the API); hiding them is a
 * convenience, the API still checks every request.
 */
export type PhoneTabKey = 'home' | 'attendance' | 'checkin' | 'me';

export type PhoneTab = { key: PhoneTabKey; href: string; label: string };

type NavModules = ReadonlyArray<{ links: ReadonlyArray<{ href: string }> }>;

const HOME: PhoneTab = { key: 'home', href: '/', label: 'Home' };
const ATTENDANCE: PhoneTab = { key: 'attendance', href: '/attendance', label: 'Attendance' };
const CHECK_IN: PhoneTab = { key: 'checkin', href: '/check-in', label: 'Check in' };
const ME: PhoneTab = { key: 'me', href: '/profile', label: 'Me' };

/** The link tabs in order; the Menu button always follows them. */
export function phoneTabs(modules: NavModules): PhoneTab[] {
  const hrefs = new Set(modules.flatMap((m) => m.links.map((l) => l.href)));
  return [HOME, ...(hrefs.has(ATTENDANCE.href) ? [ATTENDANCE] : []), ...(hrefs.has(CHECK_IN.href) ? [CHECK_IN] : []), ME];
}

/** Which tab the current page belongs to, if any. */
export function currentPhoneTab(pathname: string): PhoneTabKey | null {
  if (pathname === '/') return 'home';
  if (pathname === '/attendance' || pathname.startsWith('/attendance/')) return 'attendance';
  if (pathname === '/check-in' || pathname.startsWith('/check-in/')) return 'checkin';
  if (pathname === '/profile' || pathname.startsWith('/profile/')) return 'me';
  return null;
}
