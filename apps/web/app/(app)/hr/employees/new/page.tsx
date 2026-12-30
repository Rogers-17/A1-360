import { can } from '@a1/core/auth';
import type { PeopleOptions } from '@a1/core/services';
import { AccountForm } from '@/components/people/AccountForm';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Onboard employee — HR' };

export default async function OnboardPage() {
  const user = await getMe();
  if (!can(user.permissions, 'manage_employees')) return <ForbiddenView bare />;
  const result = await apiGet<PeopleOptions>('/api/v1/people/options');
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  return <AccountForm options={result.data} mode="employee" backHref="/hr/employees" />;
}
