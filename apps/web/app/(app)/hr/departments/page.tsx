import Link from 'next/link';
import { can } from '@a1/core/auth';
import type { DepartmentView } from '@a1/core/services';
import { LoadError } from '@/components/settings/LoadError';
import { EmptyState } from '@/components/ui/EmptyState';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Departments — HR' };

export default async function DepartmentsPage() {
  const user = await getMe();
  if (!can(user.permissions, 'manage_employees')) return <ForbiddenView bare />;
  const result = await apiGet<{ departments: DepartmentView[] }>('/api/v1/departments');
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  const rows = result.data.departments;

  return (
    <section className="card" aria-labelledby="dep-title">
      <div className="card-head">
        <div className="flex flex-col gap-0.5">
          <h2 id="dep-title" className="t-h3">
            Departments
          </h2>
          <span className="text-[13px] text-ink-3">One list, so a department is never spelled two ways. Closed departments stay on old records.</span>
        </div>
        <Link href="/hr/departments/new" className="btn btn-primary btn-sm">
          New department
        </Link>
      </div>
      {rows.length === 0 ? (
        <EmptyState title="No departments yet.">
          <span>Add the departments A-1 uses, then choose one on each staff record.</span>
        </EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="dt" style={{ minWidth: 420 }}>
            <thead>
              <tr>
                <th scope="col" style={{ width: 64 }}>
                  Order
                </th>
                <th scope="col">Department</th>
                <th scope="col">People</th>
                <th scope="col">
                  <span className="sr-only">Edit</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => (
                <tr key={d.id} className={d.isActive ? undefined : 'is-retired'}>
                  <td className="mono">{d.position}</td>
                  <td className="font-medium text-ink">
                    {d.name} {!d.isActive && <span className="badge ml-2">Closed</span>}
                  </td>
                  <td>
                    <Link href={`/hr/employees?departmentId=${d.id}`}>{d.headcount}</Link>
                  </td>
                  <td className="text-right">
                    <Link href={`/hr/departments/${d.id}`} className="btn btn-ghost btn-sm" aria-label={`Edit ${d.name}`}>
                      Edit
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
