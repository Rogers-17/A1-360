import { can } from '@a1/core/auth';
import type { CompanyView } from '@a1/core/services';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { apiGet, getMe } from '@/lib/server-api';
import { CompanyForm } from './CompanyForm';

export const metadata = { title: 'Company — Settings' };

export default async function CompanyPage() {
  const user = await getMe();
  if (!can(user.permissions, 'manage_company_details')) return <ForbiddenView bare />;
  const result = await apiGet<{ company: CompanyView }>('/api/v1/settings/company');
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  return <CompanyForm company={result.data.company} />;
}
