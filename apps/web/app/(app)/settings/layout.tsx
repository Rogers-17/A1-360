import { SettingsNav } from '@/components/settings/SettingsNav';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { getMe } from '@/lib/server-api';

/** Settings frame from the canvas: title, section tabs, then the section. */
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
      <div className="set">
        <SettingsNav links={links} />
        <div className="flex min-w-0 flex-col gap-4">{children}</div>
      </div>
    </div>
  );
}
