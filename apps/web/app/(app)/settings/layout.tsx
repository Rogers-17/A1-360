import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { getMe } from '@/lib/server-api';

/** Settings frame. Each screen has its own canvas header; the sidebar lists the sections. */
export default async function SettingsLayout({ children }: LayoutProps<'/settings'>) {
  const user = await getMe();
  const links = user.navigation.find((m) => m.key === 'settings')?.links ?? [];
  if (links.length === 0) return <ForbiddenView />;
  return <div className="page">{children}</div>;
}
