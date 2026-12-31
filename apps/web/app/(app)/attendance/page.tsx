import Link from 'next/link';
import { can } from '@a1/core/auth';
import type { MyAttendance } from '@a1/core/services';
import { PersonMonthView } from '@/components/attendance/PersonMonthView';
import { StatusChip } from '@/components/attendance/StatusChip';
import { LoadError } from '@/components/settings/LoadError';
import { EmptyState } from '@/components/ui/EmptyState';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { clock, rulesSummary } from '@/lib/attendance-labels';
import { firstParam, queryString, todayInMonrovia } from '@/lib/format';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'My attendance' };

/** My attendance (canvas MyAttendance): today, the month, and corrections I asked for. */
export default async function MyAttendancePage({ searchParams }: PageProps<'/attendance'>) {
  const me = await getMe();
  if (!can(me.permissions, 'clock_in_out')) return <ForbiddenView />;
  const sp = await searchParams;
  const month = firstParam(sp.month);
  const result = await apiGet<{ attendance: MyAttendance }>(`/api/v1/attendance/me${queryString({ month: /^\d{4}-\d{2}$/.test(month) ? month : undefined })}`);
  const today = todayInMonrovia();

  if (!result.ok) {
    const notOnRegister = result.status === 409;
    return (
      <div className="page">
        <h1 className="t-h1">My attendance</h1>
        {notOnRegister ? <EmptyState title="You are not on the staff register, so there is no attendance to show. Ask HR." /> : <LoadError status={result.status} body={result.body} />}
      </div>
    );
  }
  const a = result.data.attendance;
  const day = firstParam(sp.day);
  const selected = a.days.some((d) => d.day === day) ? day : a.month === today.slice(0, 7) ? today : null;

  return (
    <div className="page max-w-[960px]!">
      <div>
        <h1 className="t-h1">My attendance</h1>
        <p className="mt-1 text-sm text-ink-3">{rulesSummary(a.rules)}</p>
      </div>
      <section className="card flex flex-wrap items-center gap-4 p-5" aria-label="Today">
        <span className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="t-h3">
            {a.today.checkedIn ? `Checked in since ${clock(a.today.firstIn)}` : a.today.lastScanAt ? `Checked out at ${clock(a.today.lastScanAt)}` : 'Not checked in today'}
          </span>
          <span className="flex flex-wrap items-center gap-2 text-sm text-ink-3">
            <StatusChip status={a.today.status} />
            Scan the code on the door screen with your phone’s camera to check in or out.
          </span>
        </span>
        <Link href="/check-in" className="btn btn-primary">
          Check in or out
        </Link>
      </section>
      <PersonMonthView data={a} selected={selected} basePath="/attendance" currentMonth={today.slice(0, 7)} correction={{ kind: 'request' }} />
    </div>
  );
}
