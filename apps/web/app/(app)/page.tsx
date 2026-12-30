import Link from 'next/link';
import type { HomeKind } from '@a1/core/auth';
import { getMe } from '@/lib/server-api';

export const metadata = { title: 'Home' };

// Placeholder homes per role group (P0). Real widgets arrive with P10.
const HOMES: Record<HomeKind, { title: string; text: string }> = {
  executive: { title: 'Command view', text: 'Cash, approvals, projects and people across the whole business will show here.' },
  admin: { title: 'System administration', text: 'Users, roles, company settings and the audit log are managed from here.' },
  finance: { title: 'Finance home', text: 'Invoices due, payments received, expenses and requisitions waiting will show here.' },
  hr: { title: 'HR home', text: 'Who is in today, leave requests and staff records will show here.' },
  pm: { title: 'Projects home', text: 'Your projects, crews, costs and requisitions will show here.' },
  field: { title: 'Today', text: 'Your jobs for today, site check-in and assessments will show here.' },
  staff: { title: 'My A1 360', text: 'Your attendance, leave and tasks will show here.' },
};

export default async function HomePage() {
  const user = await getMe();
  const home = HOMES[user.home];
  const firstName = user.name.replace(/[[\]]/g, '').split(' ')[0];
  const links = user.navigation.flatMap((m) => m.links.filter((l) => l.href !== '/').map((l) => ({ ...l, module: m.label })));

  return (
    <div className="page">
      <div>
        <p className="t-label">{home.title}</p>
        <h1 className="t-display mt-1">Welcome, {firstName}</h1>
        <p className="mt-1 text-sm text-ink-3">{home.text}</p>
      </div>

      <section className="card p-5" aria-labelledby="ready">
        <h2 id="ready" className="t-h2">
          Ready to use
        </h2>
        {links.length === 0 ? (
          <p className="mt-2 text-sm text-ink-3">
            The modules for your role are being built. They will appear in the menu as soon as they are ready.
          </p>
        ) : (
          <ul className="mt-3 flex flex-col divide-y divide-line">
            {links.map((link) => (
              <li key={link.href} className="flex items-center justify-between gap-3 py-3">
                <span>
                  <span className="block text-sm font-semibold text-ink">{link.label}</span>
                  <span className="text-xs text-ink-3">{link.module}</span>
                </span>
                <Link href={link.href} className="btn btn-outline btn-sm">
                  Open
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
