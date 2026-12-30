import { AppShell } from '@/components/shell/AppShell';
import { roleLabel } from '@/lib/format';
import { getMe } from '@/lib/server-api';

export default async function AppLayout({ children }: LayoutProps<'/'>) {
  const user = await getMe();
  return (
    <AppShell modules={user.navigation} user={{ id: user.id, name: user.name, roleLabel: roleLabel(user.roles), photoUpdatedAt: user.photoUpdatedAt }}>
      {children}
    </AppShell>
  );
}
