import { can } from '@a1/core/auth';
import type { PermissionGroup } from '@a1/core/services';
import { RoleForm } from '@/components/people/RoleForm';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { UsersRolesHead } from '@/components/people/UsersRolesHead';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'New role — Settings' };

export default async function NewRolePage() {
  const user = await getMe();
  if (!can(user.permissions, 'manage_roles')) return <ForbiddenView bare />;
  const groups = await apiGet<{ groups: PermissionGroup[] }>('/api/v1/permissions');
  if (!groups.ok) return <LoadError status={groups.status} body={groups.body} />;
  return (
    <>
      <UsersRolesHead permissions={user.permissions} />
      <RoleForm groups={groups.data.groups} held={user.permissions} />
    </>
  );
}
