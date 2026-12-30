import { SettingsNav } from '@/components/settings/SettingsNav';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { getMe } from '@/lib/server-api';

/** HR frame: title and the HR sections the user holds a permission for. */
export default async function HrLayout({ children }: LayoutProps<'/hr'>) {
  const user = await getMe();
  const links = user.navigation.find((m) => m.key === 'hr')?.links ?? [];
  if (links.length === 0) return <ForbiddenView />;
  return (
    <div className="page">
      <div>
        <h1 className="t-h1">People</h1>
        <p className="mt-1 text-sm text-ink-3">The staff register and how A-1 is organised.</p>
      </div>
      {links.length > 1 && <SettingsNav links={links} label="HR sections" row />}
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </div>
  );
}
