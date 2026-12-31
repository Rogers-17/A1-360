import Link from 'next/link';
import type { EmployeeDetail } from '@a1/core/services';
import { Avatar } from '@/components/ui/Avatar';
import { contractBadge } from '@/lib/people-labels';

export const EMPLOYEE_TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'attendance', label: 'Attendance' },
  { key: 'documents', label: 'Documents' },
  { key: 'pay', label: 'Pay' },
] as const;
export type EmployeeTab = (typeof EMPLOYEE_TABS)[number]['key'];

/** The top of a staff record (canvas EmployeeProfile): photo, name, badges, then the tabs this person may open. */
export function EmployeeHeader({ employee: e, tab, tabs, today }: { employee: EmployeeDetail; tab: EmployeeTab; tabs: EmployeeTab[]; today: string }) {
  const contract = contractBadge(e.contract, today);
  return (
    <>
      <section className="card" aria-labelledby="emp-name">
        <div className="card-head">
          <div className="person">
            <Avatar userId={e.userId} name={e.name} photoUpdatedAt={e.photoUpdatedAt} className="size-14 text-lg" />
            <span className="flex min-w-0 flex-col gap-1">
              <h1 id="emp-name" className="t-h1">
                {e.name}
              </h1>
              <span className="text-[13px] text-ink-3">
                {[e.jobTitle, e.department?.name, e.supervisor ? `reports to ${e.supervisor.name}` : null].filter(Boolean).join(' · ') || 'No job details yet'}
              </span>
              <span className="flex flex-wrap gap-1.5">
                <span className="badge no-dot mono">{e.staffId}</span>
                {e.isActive ? <span className="badge b-success">On the register</span> : <span className="badge">Left</span>}
                {e.isActive && !e.accountActive && <span className="badge b-warning">Account closed</span>}
                <span className={`badge no-dot ${contract.tone}`}>{contract.label}</span>
              </span>
            </span>
          </div>
          <Link href="/hr/employees" className="btn btn-ghost btn-sm">
            All employees
          </Link>
        </div>
      </section>
      <nav className="tabs" aria-label="Staff record sections">
        {EMPLOYEE_TABS.filter((t) => tabs.includes(t.key)).map((t) => (
          <Link
            key={t.key}
            href={t.key === 'overview' ? `/hr/employees/${e.id}` : `/hr/employees/${e.id}?tab=${t.key}`}
            aria-current={t.key === tab ? 'page' : undefined}
          >
            {t.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
