import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { getMe } from '@/lib/server-api';

/** HR frame. Each screen has its own canvas header; the sidebar lists the sections. */
export default async function HrLayout({ children }: LayoutProps<'/hr'>) {
  const user = await getMe();
  // My attendance and Check in sit in the HR menu but live outside /hr, so they don't open this frame.
  const links = (user.navigation.find((m) => m.key === 'hr')?.links ?? []).filter((l) => l.href.startsWith('/hr/'));
  if (links.length === 0) return <ForbiddenView />;
  return <div className="page">{children}</div>;
}
