import Link from 'next/link';
import type { DaySummary } from '@a1/core/attendance';
import { Icon } from '@/components/ui/Icon';
import { clock12, dayView, monthLabel, shiftMonth } from '@/lib/attendance-labels';
import { queryString } from '@/lib/format';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

type Props = {
  month: string;
  days: DaySummary[];
  selected: string | null;
  today: string;
  /** Days with a correction waiting: their label reads "Sent". */
  pending: ReadonlySet<string>;
  basePath: string;
  params?: Record<string, string>;
  currentMonth: string;
};

/** "Wed 30 December" (canvas day panel and aria labels). */
export const dayTitle = (day: string) => new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));

/** A month of days, each a link that opens it in the day panel (canvas MyAttendance calendar). */
export function MonthCalendar({ month, days, selected, today, pending, basePath, params = {}, currentMonth }: Props) {
  const lead = (new Date(`${month}-01T00:00:00Z`).getUTCDay() + 6) % 7;
  const link = (q: Record<string, string>) => `${basePath}${queryString({ ...params, ...q })}`;
  const prev = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  return (
    <section className="card" aria-labelledby="cal-t">
      <div className="card-head">
        <h2 id="cal-t" className="t-h2">
          {monthLabel(month)}
        </h2>
        <span className="flex gap-1">
          <Link className="btn btn-ghost btn-icon btn-sm" href={link({ month: prev })} aria-label={monthLabel(prev)} scroll={false}>
            <Icon name="back" />
          </Link>
          {next <= currentMonth ? (
            <Link className="btn btn-ghost btn-icon btn-sm" href={link({ month: next })} aria-label={monthLabel(next)} scroll={false}>
              <Icon name="chevron" />
            </Link>
          ) : (
            <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label={monthLabel(next)} disabled>
              <Icon name="chevron" />
            </button>
          )}
        </span>
      </div>
      <div className="mcal" role="group" aria-label={`Days in ${monthLabel(month)}`}>
        {WEEKDAYS.map((d) => (
          <span key={d} className="dow" aria-hidden="true">
            {d}
          </span>
        ))}
        {Array.from({ length: lead }, (_, i) => (
          <span key={`lead-${i}`} className="mday blank" aria-hidden="true" />
        ))}
        {days.map((d) => {
          const v = dayView(d, today);
          const sent = pending.has(d.day);
          const label = sent ? 'Sent' : v.label;
          const cls = sent ? 'l-leave' : v.cls;
          const time = d.firstIn ? `In ${clock12(d.firstIn).replace(/ [AP]M$/, '')}` : '';
          return (
            <Link
              key={d.day}
              href={link({ month, day: d.day })}
              className={`mday s-${v.kind}`}
              aria-current={selected === d.day ? 'date' : undefined}
              aria-label={`${dayTitle(d.day)}${label ? `: ${label}` : ''}${d.firstIn ? `, in ${clock12(d.firstIn)}` : ''}`}
              scroll={false}
            >
              <span className="n">{Number(d.day.slice(8))}</span>
              {label && <span className={`lbl ${cls}`}>{label}</span>}
              {time && <span className="tm t-xs">{time}</span>}
              {label && <span className={`dot ${cls}`} aria-hidden="true" />}
            </Link>
          );
        })}
      </div>
      <div className="mlegend" aria-label="Key">
        <span className="l-ok">On time</span>
        <span className="l-late">Late</span>
        <span className="l-out">No clock-out</span>
        <span className="l-absent">Absent</span>
        <span className="l-leave">Leave</span>
        <span className="l-holiday">Holiday</span>
        <span className="l-today">Today</span>
      </div>
    </section>
  );
}
