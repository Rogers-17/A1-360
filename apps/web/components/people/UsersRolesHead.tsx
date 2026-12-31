import Link from 'next/link';
import { can, type PermissionMap } from '@a1/core/auth';
import { PageHead } from '@/components/ui/PageHead';

type Props = { permissions: PermissionMap; current?: 'roles' | 'users' };

/**
 * Header of Settings → Users and roles (canvas Roles.dc.html): one title and
 * the tabs "Roles and access | Users". Approval chains stays hidden until built.
 * Each tab shows only to people who may open it.
 */
export function UsersRolesHead({ permissions, current }: Props) {
  const tabs = [
    { key: 'roles', label: 'Roles and access', href: '/settings/roles', allowed: can(permissions, 'manage_roles') },
    { key: 'users', label: 'Users', href: '/settings/users', allowed: can(permissions, 'manage_users') },
  ].filter((t) => t.allowed);
  return (
    <>
      <PageHead
        title="Users and roles"
        subtitle="The role decides which modules they see in the menu, what they can change and what they can approve."
      />
      {current && tabs.length > 1 && (
        <nav className="tabs" aria-label="Users and roles">
          {tabs.map((t) => (
            <Link key={t.key} href={t.href} className="tab" aria-current={t.key === current ? 'page' : undefined}>
              {t.label}
            </Link>
          ))}
        </nav>
      )}
    </>
  );
}
