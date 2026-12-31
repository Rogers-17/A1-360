import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { getMe } from '@/lib/server-api';

/** Settings frame: title, then the section. The sidebar lists the sections, so there is no second menu here. */
export default async function SettingsLayout({ children }: LayoutProps<'/settings'>) {
  const user = await getMe();
  const links = user.navigation.find((m) => m.key === 'settings')?.links ?? [];
  if (links.length === 0) return <ForbiddenView />;

  return (
    <div className="page">
      <div>
        <h1 className="t-h1">Settings</h1>
        <p className="mt-1 text-sm text-ink-3">
          How A1 360 is set up for A-1. Every change is recorded in the audit log.
        </p>
      </div>
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </div>
  );
}
