import Link from 'next/link';
import { can } from '@a1/core/auth';
import type { MyAttendance } from '@a1/core/services';
import { AskCorrection } from '@/components/attendance/AskCorrection';
import { correctableDays, PersonMonthView } from '@/components/attendance/PersonMonthView';
import { LoadError } from '@/components/settings/LoadError';
import { EmptyState } from '@/components/ui/EmptyState';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { Icon } from '@/components/ui/Icon';
import { PageHead } from '@/components/ui/PageHead';
import { anyDraft, clock12, dayView, hhmm12, minutes12, monthLabel } from '@/lib/attendance-labels';
import { firstParam, queryString, todayInMonrovia } from '@/lib/format';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'My attendance' };

/** My attendance (canvas MyAttendance): today, the month, my corrections and the clock-in log. */
export default async function MyAttendancePage({ searchParams }: PageProps<'/attendance'>) {
  const me = await getMe();
  if (!can(me.permissions, 'clock_in_out')) return <ForbiddenView />;
  const sp = await searchParams;
  const month = firstParam(sp.month);
  const result = await apiGet<{ attendance: MyAttendance }>(`/api/v1/attendance/me${queryString({ month: /^\d{4}-\d{2}$/.test(month) ? month : undefined })}`);
  const today = todayInMonrovia();

  if (!result.ok) {
    return (
      <div className="page">
        <PageHead title="My attendance" />
        {result.status === 409 ? <EmptyState title="You are not on the staff register, so there is no attendance to show. Ask HR." /> : <LoadError status={result.status} body={result.body} />}
      </div>
    );
  }
  const a = result.data.attendance;
  const day = firstParam(sp.day);
  const selected = a.days.some((d) => d.day === day) ? day : a.month === today.slice(0, 7) ? today : null;
  const l = a.rules.lateness;
  const rule = l.judged ? ` Work starts at ${minutes12(l.startMinutes)}; after ${hhmm12(l.lateFrom).replace(/ [AP]M$/, '')} counts as late.` : '';

  // Today's banner: the first check-in today, how, and on time or late.
  const todayScans = a.scans.filter((s) => s.result === 'accepted' && !s.voided && s.at.slice(0, 10) === a.today.day).sort((x, y) => x.at.localeCompare(y.at));
  const firstToday = todayScans.find((s) => s.kind === 'in');
  const todaySummary = a.days.find((d) => d.day === a.today.day);
  const judged = todaySummary ? dayView(todaySummary, today).badgeLabel.toLowerCase() : '';
  const bannerTitle = a.today.checkedIn
    ? `Checked in today at ${a.today.firstIn ? clock12(a.today.firstIn) : ''}`
    : a.today.lastScanAt
      ? `Checked out today at ${clock12(a.today.lastScanAt)}`
      : 'Not checked in today';

  return (
    <div className="page">
      <PageHead
        title="My attendance"
        subtitle={`Your clock-ins for ${monthLabel(a.month)}.${rule}`}
        actions={<AskCorrection days={correctableDays(a, today)} initialDay={selected} label="Ask for a correction" className="btn btn-primary" />}
      />
      <section className="cin" aria-labelledby="cin-t">
        <span className="ic" aria-hidden="true">
          <Icon name="scan" className="ico" />
        </span>
        <span className="flex min-w-0 flex-[1_1_320px] flex-col gap-1">
          <h2 id="cin-t" className="t-h2 text-white">
            {bannerTitle}
          </h2>
          {firstToday && (
            <span className="t-sm text-navy-100">
              {[firstToday.method, firstToday.place, judged && judged !== 'today' ? judged : null].filter(Boolean).join(' · ')}
            </span>
          )}
          <span className="t-xs text-navy-200">At the office, scan the code on the reception screen. Check out the same way.</span>
        </span>
        <Link className="btn btn-accent btn-lg" href="/check-in">
          Check in or out
        </Link>
      </section>
      <PersonMonthView
        data={a}
        selected={selected}
        today={today}
        basePath="/attendance"
        currentMonth={today.slice(0, 7)}
        log={firstParam(sp.log) === 'attn' ? 'attn' : 'all'}
        correction={{ kind: 'request' }}
      />
      {anyDraft(a.rules) && <p className="t-xs muted m-0">Start time and the late rule are a draft until HR confirms them.</p>}
    </div>
  );
}
