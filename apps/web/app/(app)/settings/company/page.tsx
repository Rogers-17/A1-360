import { can } from '@a1/core/auth';
import type { CompanyView } from '@a1/core/services';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { PageHead } from '@/components/ui/PageHead';
import { apiGet, getMe } from '@/lib/server-api';
import { CompanyForm } from './CompanyForm';

export const metadata = { title: 'Company — Settings' };

export default async function CompanyPage() {
  const user = await getMe();
  if (!can(user.permissions, 'manage_company_details')) return <ForbiddenView bare />;
  const result = await apiGet<{ company: CompanyView }>('/api/v1/settings/company');
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  return (
    <>
      {/* Canvas subtitle, first sentence: the My profile, Notifications and Security tabs come in Stage 6. */}
      <PageHead title="Settings" subtitle="Company details apply to everyone and only the CEO can change them." />
      <CompanyForm company={result.data.company} />
    </>
  );
}
