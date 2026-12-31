import { can } from '@a1/core/auth';
import type { PeopleOptions, UserDetail } from '@a1/core/services';
import { UserEditor } from '@/components/people/UserEditor';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { UsersRolesHead } from '@/components/people/UsersRolesHead';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'User — Settings' };

export default async function UserPage({ params }: PageProps<'/settings/users/[id]'>) {
  const me = await getMe();
  if (!can(me.permissions, 'manage_users')) return <ForbiddenView bare />;
  const { id } = await params;
  const [user, options] = await Promise.all([
    apiGet<{ user: UserDetail }>(`/api/v1/users/${encodeURIComponent(id)}`),
    apiGet<PeopleOptions>('/api/v1/people/options'),
  ]);
  if (!user.ok) return <LoadError status={user.status} body={user.body} />;
  if (!options.ok) return <LoadError status={options.status} body={options.body} />;
  return (
    <>
      <UsersRolesHead permissions={me.permissions} />
      <UserEditor
        key={user.data.user.id}
        user={user.data.user}
        roles={options.data.roles}
        canViewEmployee={can(me.permissions, 'view_employees')}
      />
    </>
  );
}
