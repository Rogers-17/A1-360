import Link from 'next/link';
import { isDay, MONTH_CSV_HEADER, REGISTER_CSV_HEADER, type DayStatus } from '@a1/core/attendance';
import { can } from '@a1/core/auth';
import type { CorrectionView, HolidayView, MonthGrid, RollCall } from '@a1/core/services';
import { CorrectionQueue } from '@/components/attendance/CorrectionQueue';
import { ExportMonth } from '@/components/attendance/ExportMonth';
import { HolidayList } from '@/components/attendance/HolidayList';
import { RecordDay } from '@/components/attendance/RecordDay';
import { RollCallDay } from '@/components/attendance/RollCallDay';
import { StatusBadge } from '@/components/attendance/StatusChip';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { Icon } from '@/components/ui/Icon';
import { PageHead } from '@/components/ui/PageHead';
import { anyDraft, clock12, monthLabel, rulesNote, STATUS } from '@/lib/attendance-labels';
import { firstParam, longDate, queryString, shortDay, todayInMonrovia } from '@/lib/format';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Attendance — Human Resources' };

type Sp = Record<string, string | string[] | undefined>;
type Row = RollCall['rows'][number];

/** Roll-call status chips (canvas: All · On time · Late · Absent · On leave). */
const STATUS_CHIPS = [
  { key: '', label: 'All' },
  { key: 'on', label: 'On time' },
  { key: 'late', label: 'Late' },
  { key: 'absent', label: 'Absent' },
  { key: 'leave', label: 'On leave' },
] as const;
type StatusKey = (typeof STATUS_CHIPS)[number]['key'];

const isLate = (r: Row) => r.late || r.status === 'late';
const MATCH: Record<Exclude<StatusKey, ''>, (r: Row) => boolean> = {
  on: (r) => (['present', 'off_site', 'half_day'] as DayStatus[]).includes(r.status) && !isLate(r),
  late: isLate,
  absent: (r) => r.status === 'absent' || r.status === 'not_in_yet',
  leave: (r) => r.status === 'leave_paid' || r.status === 'leave_unpaid' || r.status === 'excused',
};

/** The canvas "Where" column: how they checked in, or why there is no check-in. */
function whereOf(r: Row): string {
  if (r.firstIn) return r.method ?? '—';
  if (r.status === 'absent') return 'No scan, no leave request';
  if (r.status === 'not_in_yet') return 'No scan yet';
  return STATUS[r.status].label || '—';
}

const badgeStatus = (r: Row): DayStatus => (r.late && r.status === 'present' ? 'late' : r.status);
const recordHref = (r: Row, day: string) => `/hr/employees/${r.employeeId}?tab=attendance&month=${day.slice(0, 7)}&day=${day}`;

/** What HR can do to a person's day from the roll-call: sign in, sign out, or change the times. */
const recordMode = (r: Row): 'in' | 'out' | 'edit' => (!r.firstIn ? 'in' : r.stillIn ? 'out' : 'edit');

/** HR → Attendance (canvas Attendance): one page with the roll-call, the month by person, clock corrections and holidays. */
export default async function AttendancePage({ searchParams }: PageProps<'/hr/attendance'>) {
  const me = await getMe();
  const p = me.permissions;
  const canView = can(p, 'view_attendance_records');
  const canCorrect = can(p, 'correct_attendance');
  const canHolidays = canView || can(p, 'manage_leave_types');
  if (!canView && !canCorrect) return <ForbiddenView bare />;
  const sp = await searchParams;
  const today = todayInMonrovia();
  const month = today.slice(0, 7);
  // The roll-call's day: today unless another past day is chosen.
  const asked = firstParam(sp.date);
  const date = isDay(asked) && asked < today ? asked : today;

  const [roll, grid, waiting, decided] = await Promise.all([
    canView ? apiGet<RollCall>(`/api/v1/attendance/today${date === today ? '' : `?date=${date}`}`) : null,
    canView ? apiGet<MonthGrid>(`/api/v1/attendance/month?month=${month}`) : null,
    canCorrect ? apiGet<{ corrections: CorrectionView[] }>('/api/v1/attendance/corrections?status=requested') : null,
    canCorrect ? apiGet<{ corrections: CorrectionView[] }>('/api/v1/attendance/corrections?status=approved') : null,
  ]);
  const open = waiting?.ok ? waiting.data.corrections : [];
  const recent = decided?.ok ? decided.data.corrections.slice(0, 10) : [];
  const rules = roll?.ok ? roll.data.rules : grid?.ok ? grid.data.rules : null;

  return (
    <>
      <PageHead
        title="Attendance"
        subtitle="Today’s roll-call, the month at a glance, and clock corrections to decide"
        actions={
          <>
            {can(p, 'manage_attendance_codes') && (
              <Link href="/hr/check-in-codes#rules" className="btn btn-outline">
                <Icon name="settings" />
                Attendance rules
              </Link>
            )}
            {can(p, 'view_attendance_reports') && <ExportMonth current={month} waiting={open.length} payrollColumns={MONTH_CSV_HEADER} registerColumns={REGISTER_CSV_HEADER} />}
          </>
        }
      />
      {rules && (
        <div role="note" className="card flex flex-wrap items-center gap-2.5 px-4 py-3">
          {anyDraft(rules) && <span className="badge b-warning">Draft rule</span>}
          <span className="t-sm muted-2">
            {rulesNote(rules)}
            {anyDraft(rules) && ' HR and the CEO confirm this in writing before go-live.'}
          </span>
        </div>
      )}

      {roll && (roll.ok ? <RollCallSection data={roll.data} sp={sp} today={today} waiting={canCorrect ? open : null} canCorrect={canCorrect} meId={me.id} /> : <LoadError status={roll.status} body={roll.body} />)}
      {grid && (grid.ok ? <MonthSection data={grid.data} today={today} /> : <LoadError status={grid.status} body={grid.body} />)}

      {canCorrect && (
        <section className="card" aria-labelledby="co-h">
          <div className="card-head">
            <h2 id="co-h" className="t-h3">
              Clock corrections
            </h2>
            <span className="t-xs muted">A correction never edits the original scan; it adds a record with a reason and who decided</span>
          </div>
          {waiting && !waiting.ok ? (
            <LoadError status={waiting.status} body={waiting.body} />
          ) : open.length + recent.length === 0 ? (
            <div className="empty">
              <span className="halo">
                <Icon name="check" className="ico ico-lg" />
              </span>
              <h3 className="t-h3">Nothing to decide</h3>
              <p className="t-sm muted m-0">Corrections your team asks for appear here.</p>
            </div>
          ) : (
            // Waiting first, then the latest decided ones.
            <CorrectionQueue corrections={[...open, ...recent]} />
          )}
        </section>
      )}

      {canHolidays && <HolidaysSection sp={sp} today={today} canManage={can(p, 'manage_leave_types')} />}
    </>
  );
}

function RollCallSection({ data, sp, today, waiting, canCorrect, meId }: { data: RollCall; sp: Sp; today: string; waiting: CorrectionView[] | null; canCorrect: boolean; meId: string }) {
  const c = data.counts;
  const date = data.isToday ? '' : data.date;
  // HR can sign people in or out by hand, never themselves (the API checks the same, with the team scope).
  const canRecord = (r: Row) => canCorrect && r.userId !== meId;
  const departments = [...new Set(data.rows.map((r) => r.department).filter((d): d is string => Boolean(d)))].sort((a, b) => a.localeCompare(b));
  const dept = departments.includes(firstParam(sp.dept)) ? firstParam(sp.dept) : '';
  const status = (STATUS_CHIPS.find((s) => s.key === firstParam(sp.status))?.key ?? '') as StatusKey;
  const rows = data.rows.filter((r) => (!dept || r.department === dept) && (!status || MATCH[status](r)));
  const href = (next: { dept?: string; status?: string }) => `/hr/attendance${queryString({ date, dept, status, ...next })}`;
  const oldest = waiting?.[0];

  return (
    <>
      <div className="grid-kpi">
        <div className="card kpi">
          <span className="t-label">{data.isToday ? 'Present today' : 'Present'}</span>
          <span className="t-num">{c.in}</span>
          {c.late > 0 && <span className="t-xs font-semibold text-warning">{c.late} of them late</span>}
        </div>
        <div className="card kpi">
          <span className="t-label">On leave</span>
          <span className="t-num">{c.leave}</span>
        </div>
        <div className="card kpi">
          <span className="t-label">Absent</span>
          <span className="t-num">{c.absent}</span>
          {c.absent > 0 && <span className="t-xs font-semibold text-danger">No leave request</span>}
        </div>
        {waiting && (
          <div className="card kpi">
            <span className="t-label">Corrections to decide</span>
            <span className="t-num">{waiting.length}</span>
            {oldest && <span className="t-xs muted">Oldest from {shortDay(oldest.createdAt)}</span>}
          </div>
        )}
      </div>

      <section className="card" aria-labelledby="rc-h">
        <div className="card-head">
          <h2 id="rc-h" className="t-h3">
            Roll-call · {longDate(data.date)}
          </h2>
          <span className="t-xs muted">Updated {clock12(new Date().toISOString())}</span>
        </div>
        <div className="toolbar">
          <RollCallDay date={data.date} today={today} query={queryString({ dept, status }).replace(/^\?/, '')} />
          {departments.length > 1 && (
            <div className="segwrap">
              <div className="seg" role="group" aria-label="Department">
                {['', ...departments].map((d) => (
                  <Link key={d || 'all'} href={href({ dept: d })} aria-current={dept === d ? 'page' : undefined} scroll={false}>
                    {d || 'All'}
                  </Link>
                ))}
              </div>
            </div>
          )}
          <div className="segwrap">
            <div className="seg" role="group" aria-label="Status">
              {STATUS_CHIPS.map((s) => (
                <Link key={s.key || 'all'} href={href({ status: s.key })} aria-current={status === s.key ? 'page' : undefined} scroll={false}>
                  {s.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
        {rows.length === 0 ? (
          <div className="empty">
            <span className="halo">
              <Icon name="check" className="ico ico-lg" />
            </span>
            <h3 className="t-h3">No one in this view</h3>
            <p className="t-sm muted m-0">{data.rows.length === 0 ? 'Nobody is on the register in your view.' : `Nobody matches that department and status ${data.isToday ? 'today' : 'on this day'}.`}</p>
            {(dept || status) && (
              <Link href={href({ dept: '', status: '' })} className="btn btn-outline btn-sm" scroll={false}>
                Show everyone
              </Link>
            )}
          </div>
        ) : (
          <>
            <div className="tscroll cardable">
              <table className="dt" style={{ minWidth: 880 }}>
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Department</th>
                    <th scope="col">First in</th>
                    <th scope="col">Last out</th>
                    <th scope="col">Where</th>
                    <th scope="col">Status</th>
                    {canCorrect && (
                      <th scope="col">
                        <span className="sr-only">Sign in or out by hand</span>
                      </th>
                    )}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.employeeId}>
                      <th scope="row">
                        <Link href={recordHref(r, data.date)}>{r.name}</Link>
                      </th>
                      <td>{r.department ?? '—'}</td>
                      <td>{r.firstIn ? clock12(r.firstIn) : '—'}</td>
                      <td>{r.lastOut && !r.stillIn ? clock12(r.lastOut) : '—'}</td>
                      <td>{whereOf(r)}</td>
                      <td>
                        <span className="inline-flex flex-wrap gap-1">
                          <StatusBadge status={badgeStatus(r)} />
                          {r.leftEarly && <span className="badge b-warning">Left early</span>}
                        </span>
                      </td>
                      {canCorrect && (
                        <td className="text-right">
                          {canRecord(r) && <RecordDay employeeId={r.employeeId} name={r.name} day={data.date} isToday={data.isToday} firstIn={r.firstIn} lastOut={r.stillIn ? null : r.lastOut} mode={recordMode(r)} />}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="rcards">
              {rows.map((r) => (
                <div key={r.employeeId} className="rcard rcard-col">
                  <span className="flex justify-between gap-2">
                    <Link href={recordHref(r, data.date)} className="t-body font-semibold">
                      {r.name}
                    </Link>
                    <StatusBadge status={badgeStatus(r)} />
                  </span>
                  <span className="t-sm muted">
                    {[r.department, r.firstIn ? `in ${clock12(r.firstIn)}` : null, r.lastOut && !r.stillIn ? `out ${clock12(r.lastOut)}` : null, whereOf(r)].filter(Boolean).join(' · ')}
                  </span>
                  {canRecord(r) && (
                    <span>
                      <RecordDay employeeId={r.employeeId} name={r.name} day={data.date} isToday={data.isToday} firstIn={r.firstIn} lastOut={r.stillIn ? null : r.lastOut} mode={recordMode(r)} />
                    </span>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
        <div className="pager">
          <span>
            {rows.length} shown · {c.total - c.out} expected {data.isToday ? 'today' : 'that day'}
          </span>
        </div>
      </section>
    </>
  );
}

type Cell = { cls: string; text: string; tip: string };

/** The canvas letter, colour and tooltip for each day code from the API. */
function cellOf(code: string, late: boolean, leftEarly: boolean, holiday: string | undefined): Cell {
  const base: Cell = (() => {
    switch (code) {
      case 'P':
        return late ? { cls: 'L', text: 'L', tip: 'late' } : { cls: 'P', text: 'P', tip: 'present' };
      case 'O':
        return { cls: 'P', text: 'O', tip: 'off-site' };
      case '½':
        return { cls: 'L', text: '½', tip: 'half day' };
      case 'A':
        return { cls: 'A', text: 'A', tip: 'absent' };
      case 'L':
        return { cls: 'V', text: 'V', tip: 'on leave' };
      case 'E':
        return { cls: 'V', text: 'E', tip: 'excused' };
      case 'H':
        return { cls: 'H', text: 'H', tip: holiday ? `public holiday (${holiday})` : 'public holiday' };
      case 'R':
        return { cls: 'R', text: '·', tip: 'rest day' };
      default:
        return { cls: 'F', text: '', tip: 'no record' };
    }
  })();
  return leftEarly ? { ...base, cls: `${base.cls} X`, tip: `${base.tip}, left early` } : base;
}

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const weekday = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
/** "31 Dec". */
const dayMonth = (day: string) => shortDay(day).replace(/^\S+ /, '');

function MonthSection({ data, today }: { data: MonthGrid; today: string }) {
  const rest = data.rules.restDays ?? [];
  const future = data.days.filter((d) => d > today);
  const futureNote =
    future.length === 0 ? null : future.length === 1 ? `${dayMonth(future[0]!)} has not happened yet` : `${dayMonth(future[0]!)} to ${dayMonth(future[future.length - 1]!)} have not happened yet`;
  const restName = rest.length === 1 ? WEEKDAYS[rest[0]!] : 'Rest day';

  return (
    <section className="card" aria-labelledby="mg-h">
      <div className="card-head">
        <div>
          <h2 id="mg-h" className="t-h3">
            {monthLabel(data.month)}, by person
          </h2>
          <span className="t-xs muted">Every cell is derived from the clock log, corrections and approved leave. Nothing is typed by hand.</span>
        </div>
        <div className="legend" aria-label="Key">
          {(
            [
              ['P', 'P', 'Present'],
              ['L', 'L', 'Late'],
              ['L', '½', 'Half day'],
              ['A', 'A', 'Absent'],
              ['V', 'V', 'Leave'],
              ['H', 'H', 'Holiday'],
              ['R', '·', restName],
              ['P X', 'P', 'Left early'],
            ] as const
          ).map(([cls, text, label]) => (
            <span key={label}>
              <i className={`d ${cls}`}>{text}</i>
              {label}
            </span>
          ))}
        </div>
      </div>
      {data.rows.length === 0 ? (
        <div className="empty">
          <h3 className="t-h3">Nobody was on the register in your view this month.</h3>
        </div>
      ) : (
        <div className="tscroll px-5 pt-3.5 pb-4.5">
          <table className="mgrid">
            <caption className="sr-only">Attendance for {monthLabel(data.month)}, one row per person and one column per day</caption>
            <thead>
              <tr>
                <th scope="col" className="h who">
                  Employee
                </th>
                {data.days.map((d) => (
                  <th key={d} scope="col" className={`h${rest.includes(weekday(d)) ? ' we' : ''}`}>
                    {WEEKDAYS[weekday(d)]!.slice(0, 2)}
                    <br />
                    {Number(d.slice(8))}
                  </th>
                ))}
                <th scope="col" className="h tot-h">
                  Pres.
                </th>
                <th scope="col" className="h tot-h">
                  Late
                </th>
                <th scope="col" className="h tot-h">
                  Abs.
                </th>
                <th scope="col" className="h tot-h">
                  Leave
                </th>
              </tr>
            </thead>
            <tbody>
              {data.rows.map((row) => (
                <tr key={row.employeeId}>
                  <th scope="row" className="who">
                    <Link href={`/hr/employees/${row.employeeId}?tab=attendance&month=${data.month}`}>{row.name}</Link>
                  </th>
                  {row.codes.map((code, i) => {
                    const day = data.days[i]!;
                    const cell = cellOf(code, row.late[i] ?? false, row.leftEarly[i] ?? false, data.holidays[day]);
                    const tip = `${shortDay(day)}: ${cell.tip}${row.times[i] ? ` (${row.times[i]})` : ''}`;
                    return (
                      <td key={day}>
                        <span className={`d ${cell.cls}${day === today ? ' T' : ''}`} title={tip}>
                          <span aria-hidden="true">{cell.text}</span>
                          <span className="sr-only">{tip}</span>
                        </span>
                      </td>
                    );
                  })}
                  <td className="tot">{row.totals.present}</td>
                  <td className="tot">{row.totals.late}</td>
                  <td className="tot">{row.totals.absent}</td>
                  <td className="tot">{row.totals.leavePaid + row.totals.leaveUnpaid}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="pager">
        <span>
          {data.rows.length} {data.rows.length === 1 ? 'employee' : 'employees'} shown{futureNote ? ` · ${futureNote}` : ''}
        </span>
        <Link href="/hr/employees">All employees</Link>
      </div>
    </section>
  );
}

async function HolidaysSection({ sp, today, canManage }: { sp: Sp; today: string; canManage: boolean }) {
  const thisYear = Number(today.slice(0, 4));
  const asked = Number.parseInt(firstParam(sp.year), 10);
  const year = asked >= 2020 && asked <= thisYear + 2 ? asked : thisYear;
  const result = await apiGet<{ year: number; holidays: HolidayView[] }>(`/api/v1/attendance/holidays?year=${year}`);
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  return (
    <section className="card" aria-labelledby="hol-title" id="holidays">
      <div className="card-head">
        <div className="flex flex-col gap-0.5">
          <h2 id="hol-title" className="t-h3">
            Public holidays {year}
          </h2>
          <span className="text-[13px] text-ink-3">Nobody is marked absent on these days. Anyone who checks in still gets their hours.</span>
        </div>
        <span className="flex flex-wrap gap-2">
          <Link href={`/hr/attendance?year=${year - 1}#holidays`} className="btn btn-outline btn-sm">
            ‹ {year - 1}
          </Link>
          {year < thisYear + 1 && (
            <Link href={`/hr/attendance?year=${year + 1}#holidays`} className="btn btn-outline btn-sm">
              {year + 1} ›
            </Link>
          )}
        </span>
      </div>
      <HolidayList year={year} holidays={result.data.holidays} canManage={canManage} />
    </section>
  );
}
