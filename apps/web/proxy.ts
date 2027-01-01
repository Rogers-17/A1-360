import { NextResponse, type NextRequest } from 'next/server';

// Optimistic check only: no session cookie → sign-in page. The API checks
// the session itself (expiry, idle time, permissions) on every request.
const SESSION_COOKIES = ['a1360.session_token', '__Secure-a1360.session_token'];
// /door is the check-in tablet: it has no user session, only its own screen cookie.
const PUBLIC_PATHS = ['/sign-in', '/door'];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (PUBLIC_PATHS.includes(pathname)) return NextResponse.next();
  const hasSession = SESSION_COOKIES.some((name) => request.cookies.has(name));
  if (hasSession) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = '/sign-in';
  url.search = '';
  return NextResponse.redirect(url);
}

export const config = {
  // Skip the API pass-through, Next.js assets and static files, including the
  // installable app's manifest, service worker and offline page (no data).
  matcher: ['/((?!api/|_next/|favicon.ico|.*\\.(?:svg|png|jpg|ico|webp|txt|webmanifest|js|html)$).*)'],
};
