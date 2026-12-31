import { can } from '@a1/core/auth';
import type { PermissionGroup, RoleDetail } from '@a1/core/services';
import { RoleForm } from '@/components/people/RoleForm';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { UsersRolesHead } from '@/components/people/UsersRolesHead';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Role — Settings' };

export default async function RolePage({ params }: PageProps<'/settings/roles/[id]'>) {
  const user = await getMe();
  if (!can(user.permissions, 'manage_roles')) return <ForbiddenView bare />;
  const { id } = await params;
  const [role, groups] = await Promise.all([
    apiGet<{ role: RoleDetail }>(`/api/v1/roles/${encodeURIComponent(id)}`),
    apiGet<{ groups: PermissionGroup[] }>('/api/v1/permissions'),
  ]);
  if (!role.ok) return <LoadError status={role.status} body={role.body} />;
  if (!groups.ok) return <LoadError status={groups.status} body={groups.body} />;
  return (
    <>
      <UsersRolesHead permissions={user.permissions} />
      <RoleForm key={role.data.role.id} role={role.data.role} groups={groups.data.groups} held={user.permissions} />
    </>
  );
}
