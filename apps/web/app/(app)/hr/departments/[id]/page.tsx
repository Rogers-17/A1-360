import { can } from '@a1/core/auth';
import type { DepartmentView } from '@a1/core/services';
import { DepartmentForm } from '@/components/people/DepartmentForm';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { PageHead } from '@/components/ui/PageHead';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Edit department — HR' };

export default async function EditDepartmentPage({ params }: PageProps<'/hr/departments/[id]'>) {
  const user = await getMe();
  if (!can(user.permissions, 'manage_employees')) return <ForbiddenView bare />;
  const { id } = await params;
  const result = await apiGet<{ department: DepartmentView }>(`/api/v1/departments/${encodeURIComponent(id)}`);
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  return (
    <>
      <PageHead title="Departments" />
      <DepartmentForm key={result.data.department.id} department={result.data.department} />
    </>
  );
}
