import Link from 'next/link';
import type { DaySummary } from '@a1/core/attendance';
import { STATUS, monthLabel, shiftMonth } from '@/lib/attendance-labels';
import { queryString } from '@/lib/format';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const CODE: Partial<Record<DaySummary['status'], string>> = { present: 'P', late: 'Late', off_site: 'Off-site', absent: 'A', leave_paid: 'Leave', leave_unpaid: 'Leave', excused: 'Excused', holiday: 'Hol', rest: 'Rest' };

type Props = {
  month: string;
  days: DaySummary[];
  selected: string | null;
  basePath: string;
  params?: Record<string, string>;
  currentMonth: string;
};

/** A month of days, each a link that opens its detail (canvas MyAttendance calendar). */
export function MonthCalendar({ month, days, selected, basePath, params = {}, currentMonth }: Props) {
  const lead = (new Date(`${month}-01T00:00:00Z`).getUTCDay() + 6) % 7;
  const link = (q: Record<string, string>) => `${basePath}${queryString({ ...params, ...q })}`;
  const next = shiftMonth(month, 1);
  return (
    <section className="card" aria-labelledby="cal-title">
      <div className="card-head">
        <h2 id="cal-title" className="t-h3">
          {monthLabel(month)}
        </h2>
        <span className="flex gap-2">
          <Link className="btn btn-outline btn-sm" href={link({ month: shiftMonth(month, -1) })}>
            Previous
          </Link>
          {next <= currentMonth && (
            <Link className="btn btn-outline btn-sm" href={link({ month: next })}>
              Next
            </Link>
          )}
        </span>
      </div>
      <div className="cal" role="group" aria-label={`Days of ${monthLabel(month)}`}>
        {WEEKDAYS.map((d) => (
          <span key={d} className="wd" aria-hidden="true">
            {d}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`lead-${i}`} aria-hidden="true" />
        ))}
        {days.map((d) => {
          const s = STATUS[d.status];
          const n = Number(d.day.slice(8));
          if (d.status === 'upcoming' || d.status === 'not_employed') {
            return (
              <span key={d.day} className="cell d-off" aria-label={d.day}>
                {n}
              </span>
            );
          }
          return (
            <Link
              key={d.day}
              href={link({ month, day: d.day })}
              className={s.cell}
              aria-current={selected === d.day ? 'date' : undefined}
              aria-label={`${d.day}: ${s.label || 'today'}${d.noCheckOut ? ', no check-out' : ''}`}
              scroll={false}
            >
              <span>{n}</span>
              <span className="code">{d.noCheckOut ? 'No out' : (CODE[d.status] ?? '')}</span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
