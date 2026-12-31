import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { getMe } from '@/lib/server-api';

/** HR frame: title, then the section. The sidebar lists the sections, so there is no second menu here. */
export default async function HrLayout({ children }: LayoutProps<'/hr'>) {
  const user = await getMe();
  // My attendance and My leave sit in the HR menu but live outside /hr, so they don't open this frame.
  const links = (user.navigation.find((m) => m.key === 'hr')?.links ?? []).filter((l) => l.href.startsWith('/hr/'));
  if (links.length === 0) return <ForbiddenView />;
  return (
    <div className="page">
      <div className="no-print">
        <h1 className="t-h1">People</h1>
        <p className="mt-1 text-sm text-ink-3">The staff register, how A-1 is organised, and attendance.</p>
      </div>
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </div>
  );
}
