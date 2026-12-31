import Link from 'next/link';
import { can } from '@a1/core/auth';
import type { RoleSummary } from '@a1/core/services';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { UsersRolesHead } from '@/components/people/UsersRolesHead';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Roles — Settings' };

export default async function RolesPage() {
  const user = await getMe();
  if (!can(user.permissions, 'manage_roles')) return <ForbiddenView bare />;
  const result = await apiGet<{ roles: RoleSummary[] }>('/api/v1/roles');
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;

  return (
    <>
      <UsersRolesHead permissions={user.permissions} current="roles" />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="max-w-[640px] text-sm text-ink-3">
          A role is a set of permissions. People get what their roles allow, and the server checks it on every request.
          Changes to roles need the CEO’s written approval, logged in the Decision Register.
        </p>
        <Link href="/settings/roles/new" className="btn btn-primary btn-sm">
          New role
        </Link>
      </div>
      <div className="role-grid">
        {result.data.roles.map((role) => (
          <Link key={role.id} href={`/settings/roles/${role.id}`} className="card role-card" aria-label={`Open role ${role.name}`}>
            <span className="flex flex-wrap items-center gap-2">
              <strong className="t-h3">{role.name}</strong>
              {role.isProtected && <span className="badge b-brand no-dot">Administrators</span>}
              {role.isSystem && !role.isProtected && <span className="badge no-dot">Built in</span>}
            </span>
            <span className="text-sm text-ink-3">{role.description || 'No description yet.'}</span>
            <span className="mt-auto flex gap-4 text-[13px] text-ink-2">
              <span>
                {role.people} {role.people === 1 ? 'person' : 'people'}
              </span>
              <span>
                {role.grantCount} {role.grantCount === 1 ? 'permission' : 'permissions'}
              </span>
            </span>
          </Link>
        ))}
      </div>
    </>
  );
}
