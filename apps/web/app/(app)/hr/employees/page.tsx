import Link from 'next/link';
import { can, scopesFor } from '@a1/core/auth';
import type { DepartmentView, EmployeeRow } from '@a1/core/services';
import { LoadError } from '@/components/settings/LoadError';
import { EmptyState } from '@/components/ui/EmptyState';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { Icon } from '@/components/ui/Icon';
import { PageHead } from '@/components/ui/PageHead';
import { Pager } from '@/components/ui/Pager';
import { firstParam, formatDate, initials, queryString } from '@/lib/format';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Employees — HR' };

type Page = { rows: EmployeeRow[]; total: number; page: number; pageSize: number };

export default async function EmployeesPage({ searchParams }: PageProps<'/hr/employees'>) {
  const user = await getMe();
  if (!can(user.permissions, 'view_employees')) return <ForbiddenView bare />;
  const sp = await searchParams;
  const q = firstParam(sp.q).slice(0, 100);
  const departmentId = /^\d{1,9}$/.test(firstParam(sp.departmentId)) ? firstParam(sp.departmentId) : '';
  const inactive = firstParam(sp.inactive) === '1' ? '1' : '';
  const page = Math.max(1, Number.parseInt(firstParam(sp.page), 10) || 1);
  const [list, departments] = await Promise.all([
    apiGet<Page>(`/api/v1/employees${queryString({ q, departmentId, inactive, page })}`),
    apiGet<{ departments: DepartmentView[] }>('/api/v1/departments'),
  ]);
  if (!list.ok) return <LoadError status={list.status} body={list.body} />;
  const { rows, total, pageSize } = list.data;
  const teamOnly = !scopesFor(user.permissions, 'view_employees').includes('all');
  const canOnboard = can(user.permissions, 'manage_employees');
  const filtered = Boolean(q || departmentId || inactive);
  const staffedDepartments = departments.ok ? departments.data.departments.filter((d) => d.headcount > 0).length : 0;
  const subtitle =
    !filtered && !teamOnly && departments.ok
      ? `${total} ${total === 1 ? 'employee' : 'employees'} in ${staffedDepartments} ${staffedDepartments === 1 ? 'department' : 'departments'}`
      : undefined;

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
    <section className="card" aria-labelledby="emp-title">
      <div className="card-head">
        <div className="flex flex-col gap-0.5">
          <h2 id="emp-title" className="t-h3">
            {teamOnly ? 'My team' : 'Employees'}
          </h2>
          {teamOnly && <span className="text-[13px] text-ink-3">People who report to you.</span>}
        </div>
      </div>
      <form className="toolbar" method="get" role="search" aria-label="Find employees">
        <label className="field grow">
          Search
          <input className="input" type="search" name="q" defaultValue={q} placeholder="Name, staff ID, job or department" maxLength={100} />
        </label>
        {departments.ok && departments.data.departments.length > 0 && (
          <label className="field">
            Department
            <select className="select" name="departmentId" defaultValue={departmentId}>
              <option value="">All</option>
              {departments.data.departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                  {d.isActive ? '' : ' (closed)'}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="check-row self-center pb-2">
          <input type="checkbox" className="check" name="inactive" value="1" defaultChecked={inactive === '1'} />
          <span>Include people who left</span>
        </label>
        <button type="submit" className="btn btn-outline">
          Search
        </button>
      </form>
      {rows.length === 0 ? (
        <EmptyState title={filtered ? 'Nobody matches.' : teamOnly ? 'Nobody reports to you yet.' : 'The register is empty.'}>
          {filtered && <Link href="/hr/employees">Clear the filters</Link>}
        </EmptyState>
      ) : (
        <>
          <div className="table-wide overflow-x-auto">
            <table className="dt" style={{ minWidth: 760 }}>
              <thead>
                <tr>
                  <th scope="col">Name</th>
                  <th scope="col">Staff ID</th>
                  <th scope="col">Department</th>
                  <th scope="col">Reports to</th>
                  <th scope="col">Started</th>
                  <th scope="col">
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className={row.isActive ? undefined : 'is-retired'}>
                    <td>
                      <span className="person">
                        <span className="avatar" aria-hidden="true">
                          {initials(row.name)}
                        </span>
                        <span className="flex min-w-0 flex-col">
                          <span className="person-name">{row.name}</span>
                          <span className="person-sub">{row.jobTitle || row.email}</span>
                        </span>
                      </span>
                    </td>
                    <td className="mono">{row.staffId}</td>
                    <td>{row.department?.name ?? '—'}</td>
                    <td>{row.supervisor?.name ?? '—'}</td>
                    <td>{row.isActive ? formatDate(row.startDate) : <span className="badge">Left</span>}</td>
                    <td className="text-right">
                      <Link href={`/hr/employees/${row.id}`} className="btn btn-ghost btn-sm" aria-label={`Open ${row.name}`}>
                        Open
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="rcards">
            {rows.map((row) => (
              <Link key={row.id} href={`/hr/employees/${row.id}`} className="rcard">
                <span className="avatar" aria-hidden="true">
                  {initials(row.name)}
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="person-name">{row.name}</span>
                  <span className="person-sub">
                    {[row.jobTitle, row.department?.name].filter(Boolean).join(' · ') || row.staffId}
                  </span>
                </span>
                {!row.isActive && <span className="badge">Left</span>}
              </Link>
            ))}
          </div>
        </>
      )}
      <Pager basePath="/hr/employees" page={list.data.page} pageSize={pageSize} total={total} params={{ q, departmentId, inactive }} />
    </section>
    </>
  );
}
