import { can } from '@a1/core/auth';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { PageHead } from '@/components/ui/PageHead';
import { getMe } from '@/lib/server-api';
import { StatusForm } from '../StatusForm';

export const metadata = { title: 'New status — Settings' };

export default async function NewStatusPage({ searchParams }: PageProps<'/settings/status-lists/new'>) {
  const user = await getMe();
  if (!can(user.permissions, 'manage_status_lists')) return <ForbiddenView bare />;
  const { kind } = await searchParams;
  return (
    <>
      <PageHead title="Status lists" />
      <StatusForm kind={kind === 'PROJECT' ? 'PROJECT' : 'TICKET'} />
    </>
  );
}
