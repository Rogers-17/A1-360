import { can } from '@a1/core/auth';
import type { EmployeeDetail, PeopleOptions } from '@a1/core/services';
import { EmployeeRecord } from '@/components/people/EmployeeRecord';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Employee — HR' };

export default async function EmployeePage({ params }: PageProps<'/hr/employees/[id]'>) {
  const user = await getMe();
  if (!can(user.permissions, 'view_employees')) return <ForbiddenView bare />;
  const { id } = await params;
  const result = await apiGet<{ employee: EmployeeDetail }>(`/api/v1/employees/${encodeURIComponent(id)}`);
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  const employee = result.data.employee;
  const options = employee.canManage ? await apiGet<PeopleOptions>('/api/v1/people/options') : null;
  if (options && !options.ok) return <LoadError status={options.status} body={options.body} />;
  return (
    <EmployeeRecord
      key={`${employee.id}-${employee.isActive}`}
      employee={employee}
      options={options?.ok ? options.data : null}
      canOpenAccount={can(user.permissions, 'manage_users')}
    />
  );
}
