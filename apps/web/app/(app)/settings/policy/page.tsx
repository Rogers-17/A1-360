import { can } from '@a1/core/auth';
import type { PolicyView } from '@a1/core/services';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { PageHead } from '@/components/ui/PageHead';
import { apiGet, getMe } from '@/lib/server-api';
import { PolicyForm } from './PolicyForm';

export const metadata = { title: 'Policy — Settings' };

export default async function PolicyPage() {
  const user = await getMe();
  if (!can(user.permissions, 'manage_company_details')) return <ForbiddenView bare />;
  const result = await apiGet<PolicyView>('/api/v1/settings/policy');
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  return (
    <>
      <PageHead title="Policy" />
      <PolicyForm policy={result.data} />
    </>
  );
}
