import { can } from '@a1/core/auth';
import { DepartmentForm } from '@/components/people/DepartmentForm';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { PageHead } from '@/components/ui/PageHead';
import { getMe } from '@/lib/server-api';

export const metadata = { title: 'New department — HR' };

export default async function NewDepartmentPage() {
  const user = await getMe();
  if (!can(user.permissions, 'manage_employees')) return <ForbiddenView bare />;
  return (
    <>
      <PageHead title="Departments" />
      <DepartmentForm />
    </>
  );
}
