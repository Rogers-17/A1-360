import { can } from '@a1/core/auth';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { PageHead } from '@/components/ui/PageHead';
import { getMe } from '@/lib/server-api';
import { ServiceTypeForm } from '../ServiceTypeForm';

export const metadata = { title: 'New service type — Settings' };

export default async function NewServiceTypePage() {
  const user = await getMe();
  if (!can(user.permissions, 'manage_service_types')) return <ForbiddenView bare />;
  return (
    <>
      <PageHead title="Service types" />
      <ServiceTypeForm />
    </>
  );
}
