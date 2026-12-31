import Link from 'next/link';
import type { DayStatus } from '@a1/core/attendance';
import { can, scopesFor } from '@a1/core/auth';
import type { DepartmentView, EmployeeFacets, EmployeeRow, RollCall } from '@a1/core/services';
import { EmployeeDirectory, type DirectoryQuery, type DirectorySort } from '@/components/people/EmployeeDirectory';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { Icon } from '@/components/ui/Icon';
import { PageHead } from '@/components/ui/PageHead';
import { clock12, STATUS } from '@/lib/attendance-labels';
import { firstParam, queryString } from '@/lib/format';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Employees — Human Resources' };

type ListPage = { rows: EmployeeRow[]; total: number; page: number; pageSize: number; facets: EmployeeFacets };
type Sp = Record<string, string | string[] | undefined>;

const SORTS: DirectorySort[] = ['name', '-name', 'department', '-department'];

/** Human Resources (canvas HR.dc.html): the Employees tab, and today's Attendance tab. Leave, Payroll and Recruitment come with P11. */
export default async function EmployeesPage({ searchParams }: PageProps<'/hr/employees'>) {
  const user = await getMe();
  if (!can(user.permissions, 'view_employees')) return <ForbiddenView bare />;
  const sp = await searchParams;
  const canAttendance = can(user.permissions, 'view_attendance_records');
  const tab = canAttendance && firstParam(sp.tab) === 'attendance' ? 'attendance' : 'employees';

  const query: DirectoryQuery = {
    q: firstParam(sp.q).trim().slice(0, 100),
    departmentId: /^\d{1,9}$/.test(firstParam(sp.departmentId)) ? firstParam(sp.departmentId) : '',
    status: firstParam(sp.status) === 'left' ? 'left' : 'active',
    sort: SORTS.includes(firstParam(sp.sort) as DirectorySort) ? (firstParam(sp.sort) as DirectorySort) : 'name',
  };
  // The tab count and header need the totals on the Attendance tab too: page 1 carries them.
  const listQuery = tab === 'employees' ? query : { q: '', departmentId: '', status: 'active', sort: 'name' };
  const teamOnly = !scopesFor(user.permissions, 'view_employees').includes('all');
  const [list, departments] = await Promise.all([
    apiGet<ListPage>(`/api/v1/employees${queryString({ ...listQuery, pageSize: tab === 'employees' ? 25 : 1 })}`),
    teamOnly ? null : apiGet<{ departments: DepartmentView[] }>('/api/v1/departments'),
  ]);
  if (!list.ok) return <LoadError status={list.status} body={list.body} />;
  const { facets, ...first } = list.data;
  const active = facets.totals.active;
  const staffed = departments?.ok ? departments.data.departments.filter((d) => d.headcount > 0).length : null;
  const subtitle =
    staffed !== null
      ? `${active} ${active === 1 ? 'employee' : 'employees'} in ${staffed} ${staffed === 1 ? 'department' : 'departments'}`
      : undefined;
  const canOnboard = can(user.permissions, 'manage_employees');

  return (
    <>
      <PageHead
        title="Human Resources"
        subtitle={subtitle}
        actions={
          canOnboard && (
            <Link href="/hr/employees/new" className="btn btn-primary">
              <Icon name="plus" />
              Add employee
            </Link>
          )
        }
      />
      {canAttendance && (
        <nav className="tabs" aria-label="Human Resources">
          <Link className="tab" href="/hr/employees" aria-current={tab === 'employees' ? 'page' : undefined}>
            Employees <span className="count">{active}</span>
          </Link>
          <Link className="tab" href="/hr/employees?tab=attendance" aria-current={tab === 'attendance' ? 'page' : undefined}>
            Attendance
          </Link>
        </nav>
      )}
      {tab === 'employees' ? (
        <EmployeeDirectory first={first} facets={facets} query={query} canManage={canOnboard} teamOnly={teamOnly} />
      ) : (
        <AttendanceTab sp={sp} />
      )}
    </>
  );
}

const FILTERS = [
  { key: '', label: 'All' },
  { key: 'late', label: 'Late' },
  { key: 'absent', label: 'Absent' },
  { key: 'leave', label: 'On leave' },
] as const;

const NONE: Record<(typeof FILTERS)[number]['key'], string> = {
  '': 'Nobody is on the register today.',
  late: 'Nobody is late.',
  absent: 'Nobody is absent.',
  leave: 'Nobody is on leave.',
};

const TONE = { '': '', ok: 'b-success', warn: 'b-warning', bad: 'b-danger', info: 'b-info' } as const;

/** The roll-call status badge; "Present" reads "On time" here, as in the canvas. */
function statusBadge(status: DayStatus) {
  const s = STATUS[status];
  return <span className={`badge ${TONE[s.tone]}`}>{status === 'present' ? 'On time' : s.label}</span>;
}

const longDate = (day: string) =>
  new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));

/** Canvas HR → Attendance: today's figures and who checked in, from the corrected roll-call. */
async function AttendanceTab({ sp }: { sp: Sp }) {
  const filter = FILTERS.find((f) => f.key === firstParam(sp.status))?.key ?? '';
  const result = await apiGet<RollCall>(`/api/v1/attendance/today${queryString({ status: filter })}`);
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  const { counts: c, rows, rules, date } = result.data;
  const expected = c.total - c.out;
  const l = rules.lateness;

  return (
    <>
      <div className="grid-kpi">
        <div className="card kpi">
          <span className="t-label">Present today</span>
          <span className="t-num">{c.in}</span>
          {c.late > 0 && <span className="t-xs font-semibold text-warning">{c.late} of them late</span>}
        </div>
        <div className="card kpi">
          <span className="t-label">On leave</span>
          <span className="t-num">{c.leave}</span>
          {c.leave > 0 && <span className="t-xs muted">All approved</span>}
        </div>
        <div className="card kpi">
          <span className="t-label">Absent</span>
          <span className="t-num">{c.absent}</span>
          {c.absent > 0 && <span className="t-xs font-semibold text-danger">No leave request</span>}
        </div>
        <div className="card kpi">
          <span className="t-label">Expected</span>
          <span className="t-num">{expected}</span>
          <span className="t-xs muted">{longDate(date)}</span>
        </div>
      </div>
      <section className="card" aria-label="Check-ins today">
        <div className="toolbar">
          <div className="seg" role="group" aria-label="Show">
            {FILTERS.map((f) => (
              <Link
                key={f.key}
                href={`/hr/employees${queryString({ tab: 'attendance', status: f.key })}`}
                aria-current={filter === f.key ? 'page' : undefined}
                scroll={false}
              >
                {f.label}
              </Link>
            ))}
          </div>
          <span className="t-xs muted ml-auto">
            {l.judged ? `Late rule is set by HR in Settings (after ${l.lateFrom}${rules.latenessDraft ? ', draft' : ''}).` : 'No late rule is set yet: HR sets it in Settings.'}
          </span>
        </div>
        {rows.length === 0 ? (
          <div className="empty">
            <h2 className="t-h3">{NONE[filter]}</h2>
          </div>
        ) : (
          <div className="tscroll">
            <table className="dt" style={{ minWidth: 760 }}>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Department</th>
                  <th scope="col">Checked in</th>
                  <th scope="col">How</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.employeeId}>
                    <th scope="row">{r.name}</th>
                    <td>{r.department ?? '—'}</td>
                    <td>{r.firstIn ? clock12(r.firstIn) : '—'}</td>
                    <td>{r.method ?? '—'}</td>
                    <td>{statusBadge(r.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="pager">
          <span>
            {rows.length} shown · {expected} expected today
          </span>
        </div>
      </section>
    </>
  );
}
