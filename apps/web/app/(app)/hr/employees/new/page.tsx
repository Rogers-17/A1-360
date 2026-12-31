import { can } from '@a1/core/auth';
import type { PeopleOptions } from '@a1/core/services';
import { AccountForm } from '@/components/people/AccountForm';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { PageHead } from '@/components/ui/PageHead';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Add employee — Human Resources' };

export default async function OnboardPage() {
  const user = await getMe();
  if (!can(user.permissions, 'manage_employees')) return <ForbiddenView bare />;
  const result = await apiGet<PeopleOptions>('/api/v1/people/options');
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  return (
    <>
      <PageHead title="Human Resources" />
      <AccountForm options={result.data} mode="employee" backHref="/hr/employees" />
    </>
  );
}
