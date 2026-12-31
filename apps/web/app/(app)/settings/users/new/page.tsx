import { can } from '@a1/core/auth';
import type { PeopleOptions } from '@a1/core/services';
import { AccountForm } from '@/components/people/AccountForm';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { UsersRolesHead } from '@/components/people/UsersRolesHead';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'New user — Settings' };

export default async function NewUserPage() {
  const user = await getMe();
  if (!can(user.permissions, 'manage_users')) return <ForbiddenView bare />;
  const result = await apiGet<PeopleOptions>('/api/v1/people/options');
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  return (
    <>
      <UsersRolesHead permissions={user.permissions} />
      <AccountForm options={result.data} mode="user" backHref="/settings/users" />
    </>
  );
}
