import { can } from '@a1/core/auth';
import { CheckIn } from '@/components/attendance/CheckIn';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { firstParam } from '@/lib/format';
import { getMe } from '@/lib/server-api';

export const metadata = { title: 'Check in' };

/** Where a scanned code lands (canvas MobileCheckIn). The phone's own camera opens this link. */
export default async function CheckInPage({ searchParams }: PageProps<'/check-in'>) {
  const me = await getMe();
  if (!can(me.permissions, 'clock_in_out')) return <ForbiddenView />;
  const code = firstParam((await searchParams).c).slice(0, 300);
  return (
    <div className="page">
      <CheckIn code={code || null} firstName={me.name.split(/\s+/)[0] ?? ''} />
    </div>
  );
}
