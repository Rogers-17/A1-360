import { can } from '@a1/core/auth';
import type { StatusView } from '@a1/core/services';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { PageHead } from '@/components/ui/PageHead';
import { apiGet, getMe } from '@/lib/server-api';
import { StatusForm } from '../StatusForm';

export const metadata = { title: 'Edit status — Settings' };

export default async function EditStatusPage({ params }: PageProps<'/settings/status-lists/[id]'>) {
  const user = await getMe();
  if (!can(user.permissions, 'manage_status_lists')) return <ForbiddenView bare />;
  const { id } = await params;
  const result = await apiGet<{ status: StatusView }>(`/api/v1/settings/status-options/${encodeURIComponent(id)}`);
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  return (
    <>
      <PageHead title="Status lists" />
      <StatusForm key={result.data.status.id} status={result.data.status} kind={result.data.status.kind} />
    </>
  );
}
