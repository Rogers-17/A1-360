import { can } from '@a1/core/auth';
import type { MyAttendance, OwnProfile } from '@a1/core/services';
import { CheckIn } from '@/components/attendance/CheckIn';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { firstParam } from '@/lib/format';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Check in' };

/** Where a scanned code lands (canvas MobileCheckIn). The phone's own camera opens this link. */
export default async function CheckInPage({ searchParams }: PageProps<'/check-in'>) {
  const me = await getMe();
  if (!can(me.permissions, 'clock_in_out')) return <ForbiddenView />;
  const code = firstParam((await searchParams).c).slice(0, 300);
  // Header, today's state and the rules; check-in still works if either fails to load.
  const [profile, attendance] = await Promise.all([apiGet<{ profile: OwnProfile }>('/api/v1/profile'), apiGet<{ attendance: MyAttendance }>('/api/v1/attendance/me')]);
  const p = profile.ok ? profile.data.profile : null;
  const a = attendance.ok ? attendance.data.attendance : null;
  return (
    <div className="page">
      <CheckIn
        code={code || null}
        person={{
          userId: me.id,
          name: me.name,
          staffId: p?.employee?.staffId ?? null,
          department: p?.employee?.department ?? null,
          photoUpdatedAt: me.photoUpdatedAt,
          gender: p?.details.gender ?? null,
        }}
        today={a ? { checkedIn: a.today.checkedIn, firstIn: a.today.firstIn, lastScanAt: a.today.lastScanAt } : null}
        rules={a?.rules ?? null}
      />
    </div>
  );
}
