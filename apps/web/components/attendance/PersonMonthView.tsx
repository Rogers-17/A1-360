import Link from 'next/link';
import type { DaySummary } from '@a1/core/attendance';
import type { PersonMonth, ScanView } from '@a1/core/services';
import { Icon } from '@/components/ui/Icon';
import { REFUSAL_LABELS, clock12, dayView, hhmm12 } from '@/lib/attendance-labels';
import { queryString } from '@/lib/format';
import { AskCorrection } from './AskCorrection';
import { CorrectionForm } from './CorrectionForm';
import { dayTitle, MonthCalendar } from './MonthCalendar';

type Props = {
  data: PersonMonth;
  selected: string | null;
  today: string;
  basePath: string;
  params?: Record<string, string>;
  currentMonth: string;
  /** The clock-in log filter: every working day, or only late and missing ones. */
  log: 'all' | 'attn';
  /** request: My attendance (the person asks). direct: someone who may correct this person. */
  correction: { kind: 'request' } | { kind: 'direct'; employeeId: number; name: string } | null;
};

/** Working days, and the ones a correction can be asked for. */
const WORK_KINDS = new Set(['ok', 'late', 'out', 'absent', 'today']);
const FIXABLE = WORK_KINDS;
const hoursOf = (d: DaySummary) => (d.stillIn ? 'Running' : d.minutes > 0 ? `${(d.minutes / 60).toFixed(1)} h` : '—');
const outOf = (d: DaySummary) => (d.stillIn ? 'Still at work' : d.lastOut ? clock12(d.lastOut) : d.firstIn ? 'Missing' : '—');
const dayMonth = (day: string) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
/** "3, 10 and 17 Dec". */
const dayList = (days: string[]) => {
  if (days.length === 0) return '';
  const nums = days.map((d) => String(Number(d.slice(8))));
  const month = dayMonth(days[0]!).replace(/^\d+ /, '');
  return `${nums.length > 1 ? `${nums.slice(0, -1).join(', ')} and ${nums[nums.length - 1]}` : nums[0]} ${month}`;
};

/** One person's month (canvas MyAttendance; also the employee record's Attendance tab). */
export function PersonMonthView({ data, selected, today, basePath, params = {}, currentMonth, log, correction }: Props) {
  // Accepted scans, earliest first; a day's first check-in says where and how.
  const accepted = data.scans.filter((s) => s.result === 'accepted' && !s.voided).sort((a, b) => a.at.localeCompare(b.at));
  const firstScan = (day: string): ScanView | undefined => accepted.find((s) => s.at.slice(0, 10) === day && s.kind === 'in') ?? accepted.find((s) => s.at.slice(0, 10) === day);
  const pending = new Set(data.corrections.filter((c) => c.status === 'requested').map((c) => c.day));
  const views = new Map(data.days.map((d) => [d.day, dayView(d, today)]));

  // Figures so far (canvas KPIs): working days up to today.
  const work = data.days.filter((d) => WORK_KINDS.has(views.get(d.day)!.kind) && d.status !== 'not_in_yet');
  const worked = work.filter((d) => d.firstIn);
  const lateDays = worked.filter((d) => d.late || d.status === 'late');
  const onTime = worked.length - lateDays.length;
  const attention = data.days.filter((d) => (d.status === 'absent' || d.noCheckOut) && !pending.has(d.day));
  const l = data.rules.lateness;

  const day = selected ? data.days.find((d) => d.day === selected) : undefined;
  const v = day ? views.get(day.day)! : null;
  const scan = day ? firstScan(day.day) : undefined;
  const fixable = (d: DaySummary) => FIXABLE.has(views.get(d.day)!.kind);
  const fixDays = correctableDays(data, today);
  const note = day
    ? [
        day.status === 'absent' ? 'No clock-in recorded. If you were working, ask for a correction.' : null,
        day.noCheckOut ? 'You clocked in but not out. Hours count only once you fix it.' : null,
        (day.late || day.status === 'late') && l.judged ? `Clocked in after ${hhmm12(l.lateFrom)}.` : null,
        day.leftEarly && data.rules.workdayEnd ? `Clocked out before ${hhmm12(data.rules.workdayEnd)}.` : null,
        day.workedOnLeave ? 'Worked while on leave.' : null,
        scan?.lateReason ? `Reason given: ${scan.lateReason}` : null,
      ]
        .filter(Boolean)
        .join(' ')
    : '';
  const dayScans = day ? data.scans.filter((s) => s.at.slice(0, 10) === day.day) : [];

  const logDays = work.filter((d) => log === 'all' || d.status === 'absent' || d.noCheckOut || d.late || d.status === 'late');
  const logHref = (value: 'all' | 'attn') => `${basePath}${queryString({ ...params, month: data.month, day: selected ?? undefined, log: value === 'all' ? undefined : value })}`;
  const placeOf = (d: DaySummary) => firstScan(d.day)?.place ?? (d.holidayName || '—');
  const own = correction?.kind === 'request';

  return (
    <>
      <div className="grid-kpi">
        <div className="card kpi">
          <span className="t-label">Days at work</span>
          <span className="t-num">{worked.length}</span>
          <span className="t-xs muted">of {work.length} working days so far</span>
        </div>
        <div className="card kpi">
          <span className="t-label">On time</span>
          <span className="t-num">{worked.length ? Math.round((onTime / worked.length) * 100) : 0}%</span>
          <span className="t-xs muted">
            {onTime} {onTime === 1 ? 'day' : 'days'}
            {l.judged ? ` by ${hhmm12(l.lateFrom)}` : ''}
          </span>
        </div>
        <div className="card kpi">
          <span className="t-label">Late</span>
          <span className="t-num">{lateDays.length}</span>
          {lateDays.length > 0 && <span className="t-xs font-semibold text-warning">{dayList(lateDays.map((d) => d.day))}</span>}
        </div>
        <div className="card kpi">
          <span className="t-label">{own ? 'Needs your attention' : 'Needs attention'}</span>
          <span className="t-num">{attention.length}</span>
          <span className={`t-xs font-semibold ${attention.length ? 'text-danger' : 'muted'}`}>
            {attention.length ? attention.map((d) => `${dayMonth(d.day)} ${d.status === 'absent' ? 'absent' : 'no clock-out'}`).join(' · ') : 'All clear'}
          </span>
        </div>
      </div>

      <div className="split">
        <MonthCalendar month={data.month} days={data.days} selected={selected} today={today} pending={pending} basePath={basePath} params={params} currentMonth={currentMonth} />
        <aside className="stack">
          <section className="card" aria-labelledby="day-t">
            {day && v ? (
              <>
                <div className="card-head">
                  <h2 id="day-t" className="t-h3">
                    {dayTitle(day.day)}
                  </h2>
                  <span className={`badge ${v.badge}`}>{v.badgeLabel}</span>
                </div>
                <div className="card-pad flex flex-col gap-3.5">
                  <dl className="dl">
                    <dt>Clock in</dt>
                    <dd>{day.firstIn ? clock12(day.firstIn) : '—'}</dd>
                    <dt>Clock out</dt>
                    <dd>{outOf(day)}</dd>
                    <dt>Hours</dt>
                    <dd>{hoursOf(day)}</dd>
                    <dt>Where</dt>
                    <dd>{scan?.place ?? (day.holidayName || (v.kind === 'leave' ? v.badgeLabel : '—'))}</dd>
                    <dt>How</dt>
                    <dd>{scan?.method ?? '—'}</dd>
                    {correction?.kind === 'direct' && (
                      <>
                        <dt>Scans</dt>
                        <dd>
                          {dayScans.length === 0
                            ? 'None'
                            : dayScans
                                .slice()
                                .reverse()
                                .map((s) => (
                                  <span key={s.id} className="block">
                                    {clock12(s.at)} · {s.result === 'refused' ? `Refused (${REFUSAL_LABELS[s.refusedReason ?? ''] ?? s.refusedReason})` : s.kind === 'out' ? 'Check-out' : 'Check-in'}
                                    {s.voided && ' · removed by a correction'}
                                    {s.correctedTo && ` · corrected to ${clock12(s.correctedTo)}`}
                                  </span>
                                ))}
                        </dd>
                      </>
                    )}
                  </dl>
                  {note && <div className="warn-line">{note}</div>}
                  {pending.has(day.day) && <span className="badge b-info self-start">Correction sent · with HR</span>}
                  {own && fixable(day) && !pending.has(day.day) && (
                    <AskCorrection days={fixDays} initialDay={day.day} label="Ask for a correction for this day" className="btn btn-outline" />
                  )}
                </div>
                {correction?.kind === 'direct' && fixable(day) && (
                  <CorrectionForm
                    key={day.day}
                    day={day.day}
                    scans={dayScans.filter((s) => s.result === 'accepted' && !s.voided).map((s) => ({ id: s.id, kind: s.kind, at: s.correctedTo ?? s.at }))}
                    mode={correction}
                  />
                )}
              </>
            ) : (
              <div className="card-pad">
                <h2 id="day-t" className="t-h3">
                  Choose a day
                </h2>
                <p className="t-sm muted mt-1">Tap a day in the calendar to see its clock-in and clock-out.</p>
              </div>
            )}
          </section>
          <section className="card" aria-labelledby="cor-t">
            <div className="card-head">
              <h2 id="cor-t" className="t-h3">
                {own ? 'My corrections' : 'Corrections'}
              </h2>
            </div>
            {data.corrections.length === 0 ? (
              <p className="t-sm muted px-5 py-4">No corrections this month.</p>
            ) : (
              <ul className="timeline px-5 pt-1 pb-3">
                {data.corrections.map((c) => {
                  const s = { requested: ['Waiting', 'b-warning'], approved: ['Approved', 'b-success'], rejected: ['Rejected', 'b-danger'] }[c.status];
                  const why =
                    c.status === 'requested'
                      ? `${c.reasonLabel} · waiting for HR`
                      : c.status === 'approved'
                        ? `${c.reasonLabel} · approved${c.decidedBy ? ` by ${c.decidedBy}` : ''}`
                        : `Rejected${c.decidedBy ? ` by ${c.decidedBy}` : ''}: ${c.rejectReason ?? ''}`;
                  return (
                    <li key={c.id}>
                      <span className="avatar size-6! text-[10px]!" aria-hidden="true">
                        C
                      </span>
                      <span className="flex flex-col gap-0.5">
                        <span className="flex justify-between gap-2">
                          <strong className="t-sm">
                            COR-{String(c.id).padStart(4, '0')} · {dayMonth(c.day)}
                          </strong>
                          <span className={`badge ${s[1]}`}>{s[0]}</span>
                        </span>
                        <span className="t-xs muted">{why}</span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </aside>
      </div>

      <section className="card" aria-labelledby="log-t">
        <div className="toolbar">
          <h2 id="log-t" className="t-h3 mr-auto">
            Clock-in log
          </h2>
          <div className="seg" role="group" aria-label="Show">
            <Link href={logHref('all')} aria-current={log === 'all' ? 'page' : undefined} scroll={false}>
              All days
            </Link>
            <Link href={logHref('attn')} aria-current={log === 'attn' ? 'page' : undefined} scroll={false}>
              Late or missing
            </Link>
          </div>
        </div>
        {logDays.length === 0 ? (
          <div className="empty">
            <span className="halo">
              <Icon name="check" className="ico ico-lg" />
            </span>
            <h3 className="t-h3">{log === 'attn' ? 'Nothing needs your attention' : 'No working days yet'}</h3>
            <p className="t-sm muted m-0">{log === 'attn' ? 'Every day this month is complete.' : 'Days appear here once they start.'}</p>
            {log === 'attn' && (
              <Link href={logHref('all')} className="btn btn-outline btn-sm" scroll={false}>
                Show all days
              </Link>
            )}
          </div>
        ) : (
          <>
            <div className="tscroll cardable">
              <table className="dt" style={{ minWidth: 760 }}>
                <thead>
                  <tr>
                    <th scope="col">Day</th>
                    <th scope="col">In</th>
                    <th scope="col">Out</th>
                    <th scope="col" className="num">
                      Hours
                    </th>
                    <th scope="col">Where</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {logDays.map((d) => {
                    const dv = views.get(d.day)!;
                    return (
                      <tr key={d.day} className={selected === d.day ? 'is-selected' : undefined}>
                        <th scope="row">{dayTitle(d.day)}</th>
                        <td>{d.firstIn ? clock12(d.firstIn) : '—'}</td>
                        <td>{outOf(d)}</td>
                        <td className="num">{hoursOf(d)}</td>
                        <td>{placeOf(d)}</td>
                        <td>
                          <span className={`badge ${dv.badge}`}>
                            {dv.badgeLabel}
                            {pending.has(d.day) ? ' · correction sent' : ''}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="rcards" aria-label="Clock-in log">
              {logDays.map((d) => {
                const dv = views.get(d.day)!;
                return (
                  <div key={d.day} className="rcard rcard-col">
                    <span className="flex justify-between gap-2">
                      <strong className="t-sm">{dayTitle(d.day)}</strong>
                      <span className={`badge ${dv.badge}`}>{dv.badgeLabel}</span>
                    </span>
                    <span className="t-xs muted">
                      {d.firstIn ? clock12(d.firstIn) : '—'} – {outOf(d)} · {placeOf(d)}
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>
    </>
  );
}

/** The days a person can ask to correct, for the page header's "Ask for a correction". */
export function correctableDays(data: PersonMonth, today: string): { value: string; label: string }[] {
  return data.days
    .filter((d) => FIXABLE.has(dayView(d, today).kind))
    .reverse()
    .map((d) => ({ value: d.day, label: `${dayTitle(d.day)} · ${dayView(d, today).badgeLabel}` }));
}
