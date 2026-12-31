import Link from 'next/link';
import { can } from '@a1/core/auth';
import type { CorrectionView, DepartmentView, HolidayView, MonthGrid, RollCall } from '@a1/core/services';
import { CorrectionQueue } from '@/components/attendance/CorrectionQueue';
import { HolidayList } from '@/components/attendance/HolidayList';
import { Kpis } from '@/components/attendance/Kpis';
import { StatusChip } from '@/components/attendance/StatusChip';
import { LoadError } from '@/components/settings/LoadError';
import { Avatar } from '@/components/ui/Avatar';
import { EmptyState } from '@/components/ui/EmptyState';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { PageHead } from '@/components/ui/PageHead';
import { clock, monthLabel, rulesSummary, shiftMonth } from '@/lib/attendance-labels';
import { firstParam, formatDate, queryString, todayInMonrovia } from '@/lib/format';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Attendance — HR' };

const TABS = [
  { key: 'today', label: 'Today' },
  { key: 'month', label: 'Month' },
  { key: 'corrections', label: 'Corrections' },
  { key: 'holidays', label: 'Holidays' },
] as const;
type Tab = (typeof TABS)[number]['key'];

const STATUS_FILTERS = [
  { key: '', label: 'Everyone' },
  { key: 'in', label: 'In' },
  { key: 'late', label: 'Late' },
  { key: 'absent', label: 'Absent' },
  { key: 'leave', label: 'On leave' },
  { key: 'out', label: 'Rest day or holiday' },
] as const;

const idOrEmpty = (v: string) => (/^\d{1,9}$/.test(v) ? v : '');

/** HR → Attendance (canvas Attendance): today's roll-call, the month grid, corrections and holidays. */
export default async function AttendancePage({ searchParams }: PageProps<'/hr/attendance'>) {
  const me = await getMe();
  const p = me.permissions;
  const canView = can(p, 'view_attendance_records');
  const canCorrect = can(p, 'correct_attendance');
  if (!canView && !canCorrect) return <ForbiddenView bare />;
  const tabs: Tab[] = [...(canView ? (['today', 'month'] as const) : []), ...(canCorrect ? (['corrections'] as const) : []), ...(canView || can(p, 'manage_leave_types') ? (['holidays'] as const) : [])];
  const sp = await searchParams;
  const asked = firstParam(sp.tab) as Tab;
  const tab: Tab = tabs.includes(asked) ? asked : tabs[0]!;
  const today = todayInMonrovia();

  return (
    <>
      <PageHead title="Attendance" subtitle="Today’s roll-call, the month at a glance, and clock corrections to decide" />
      {tabs.length > 1 && (
        <nav className="tabs" aria-label="Attendance views">
          {TABS.filter((t) => tabs.includes(t.key)).map((t) => (
            <Link key={t.key} href={t.key === tabs[0] ? '/hr/attendance' : `/hr/attendance?tab=${t.key}`} aria-current={t.key === tab ? 'page' : undefined}>
              {t.label}
            </Link>
          ))}
        </nav>
      )}
      {tab === 'today' && <TodayTab sp={sp} today={today} />}
      {tab === 'month' && <MonthTab sp={sp} today={today} canExport={can(p, 'view_attendance_reports')} />}
      {tab === 'corrections' && <CorrectionsTab sp={sp} />}
      {tab === 'holidays' && <HolidaysTab sp={sp} today={today} canManage={can(p, 'manage_leave_types')} />}
    </>
  );
}

type Sp = Record<string, string | string[] | undefined>;

async function departments() {
  const result = await apiGet<{ departments: DepartmentView[] }>('/api/v1/departments');
  return result.ok ? result.data.departments : [];
}

function DepartmentSelect({ list, value }: { list: DepartmentView[]; value: string }) {
  if (list.length === 0) return null;
  return (
    <label className="field">
      Department
      <select className="select" name="departmentId" defaultValue={value}>
        <option value="">All</option>
        {list.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
            {d.isActive ? '' : ' (closed)'}
          </option>
        ))}
      </select>
    </label>
  );
}

async function TodayTab({ sp, today }: { sp: Sp; today: string }) {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(firstParam(sp.date)) && firstParam(sp.date) <= today ? firstParam(sp.date) : '';
  const departmentId = idOrEmpty(firstParam(sp.departmentId));
  const status = STATUS_FILTERS.some((s) => s.key === firstParam(sp.status)) ? firstParam(sp.status) : '';
  const [result, deps] = await Promise.all([apiGet<RollCall>(`/api/v1/attendance/today${queryString({ date, departmentId, status })}`), departments()]);
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  const r = result.data;
  const c = r.counts;
  const filtered = Boolean(departmentId || status);
  const recordLink = (id: number) => `/hr/employees/${id}?tab=attendance&month=${r.date.slice(0, 7)}&day=${r.date}`;
  const timeCell = (row: RollCall['rows'][number]) => (row.firstIn ? `${clock(row.firstIn)} – ${row.stillIn ? 'still in' : clock(row.lastOut)}` : '—');

  return (
    <>
      <Kpis
        label={r.isToday ? 'Today' : formatDate(r.date)}
        items={[
          { label: 'In', value: c.in },
          { label: 'Late', value: c.late },
          { label: r.isToday ? 'Not in or absent' : 'Absent', value: c.absent },
          { label: 'On leave', value: c.leave },
          { label: 'On the register', value: c.total },
        ]}
      />
      <section className="card" aria-labelledby="roll-title">
        <div className="card-head">
          <div className="flex flex-col gap-0.5">
            <h2 id="roll-title" className="t-h3">
              {r.isToday ? 'Who is in today' : `Who was in on ${formatDate(r.date)}`}
            </h2>
            <span className="text-[13px] text-ink-3">{rulesSummary(r.rules)}</span>
          </div>
        </div>
        <form className="toolbar" method="get" aria-label="Filter the roll-call">
          <input type="hidden" name="tab" value="today" />
          <label className="field">
            Day
            <input className="input" type="date" name="date" defaultValue={r.date} max={today} />
          </label>
          <DepartmentSelect list={deps} value={departmentId} />
          <label className="field">
            Showing
            <select className="select" name="status" defaultValue={status}>
              {STATUS_FILTERS.map((s) => (
                <option key={s.key} value={s.key}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="btn btn-outline">
            Show
          </button>
        </form>
        {r.rows.length === 0 ? (
          <EmptyState title={filtered ? 'Nobody matches.' : 'Nobody on the register in your view.'}>{filtered && <Link href={`/hr/attendance${queryString({ date })}`}>Clear the filters</Link>}</EmptyState>
        ) : (
          <>
            <div className="table-wide overflow-x-auto">
              <table className="dt" style={{ minWidth: 760 }}>
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Department</th>
                    <th scope="col">Status</th>
                    <th scope="col">In – out</th>
                    <th scope="col">How</th>
                    <th scope="col">
                      <span className="sr-only">Open</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {r.rows.map((row) => (
                    <tr key={row.employeeId}>
                      <td>
                        <span className="person">
                          <Avatar userId={row.userId} name={row.name} photoUpdatedAt={row.photoUpdatedAt} />
                          <span className="flex min-w-0 flex-col">
                            <span className="person-name">{row.name}</span>
                            <span className="person-sub mono">{row.staffId}</span>
                          </span>
                        </span>
                      </td>
                      <td>{row.department ?? '—'}</td>
                      <td>
                        <span className="flex flex-wrap gap-1">
                          <StatusChip status={row.status} />
                          {row.late && row.status !== 'late' && <span className="chip warn">Late</span>}
                          {row.leftEarly && <span className="chip warn">Left early</span>}
                        </span>
                      </td>
                      <td className="mono">{timeCell(row)}</td>
                      <td>{row.method ?? '—'}</td>
                      <td className="text-right">
                        <Link href={recordLink(row.employeeId)} className="btn btn-ghost btn-sm" aria-label={`Open ${row.name}’s attendance`}>
                          Open
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="rcards">
              {r.rows.map((row) => (
                <Link key={row.employeeId} href={recordLink(row.employeeId)} className="rcard">
                  <Avatar userId={row.userId} name={row.name} photoUpdatedAt={row.photoUpdatedAt} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="person-name">{row.name}</span>
                    <span className="person-sub">{[row.department, row.firstIn ? timeCell(row) : null].filter(Boolean).join(' · ') || row.staffId}</span>
                  </span>
                  <StatusChip status={row.status} />
                </Link>
              ))}
            </div>
          </>
        )}
      </section>
    </>
  );
}

async function MonthTab({ sp, today, canExport }: { sp: Sp; today: string; canExport: boolean }) {
  const asked = firstParam(sp.month);
  const month = /^\d{4}-\d{2}$/.test(asked) ? asked : today.slice(0, 7);
  const departmentId = idOrEmpty(firstParam(sp.departmentId));
  const [result, deps] = await Promise.all([apiGet<MonthGrid>(`/api/v1/attendance/month${queryString({ month, departmentId })}`), departments()]);
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  const g = result.data;
  const current = today.slice(0, 7);
  const href = (m: string) => `/hr/attendance${queryString({ tab: 'month', month: m, departmentId })}`;

  return (
    <section className="card" aria-labelledby="grid-title">
      <div className="card-head">
        <div className="flex flex-col gap-0.5">
          <h2 id="grid-title" className="t-h3">
            {monthLabel(g.month)}
          </h2>
          <span className="text-[13px] text-ink-3">
            P present · ½ half day · O off-site · A absent · L leave · E excused · H holiday · R rest day · amber = late · dotted = left early
          </span>
        </div>
        <span className="flex flex-wrap gap-2">
          <Link href={href(shiftMonth(g.month, -1))} className="btn btn-outline btn-sm" aria-label="Previous month">
            ‹ Previous
          </Link>
          {g.month < current && (
            <Link href={href(shiftMonth(g.month, 1))} className="btn btn-outline btn-sm" aria-label="Next month">
              Next ›
            </Link>
          )}
          {canExport && (
            <>
              <a href={`/api/v1/attendance/register.csv?month=${g.month}`} className="btn btn-outline btn-sm" download>
                Daily register CSV
              </a>
              <a href={`/api/v1/attendance/month.csv?month=${g.month}`} className="btn btn-primary btn-sm" download>
                Payroll CSV
              </a>
            </>
          )}
        </span>
      </div>
      {deps.length > 0 && (
        <form className="toolbar" method="get" aria-label="Filter the month">
          <input type="hidden" name="tab" value="month" />
          <input type="hidden" name="month" value={g.month} />
          <DepartmentSelect list={deps} value={departmentId} />
          <button type="submit" className="btn btn-outline">
            Show
          </button>
        </form>
      )}
      {g.rows.length === 0 ? (
        <EmptyState title="Nobody was on the register in your view this month." />
      ) : (
        <div className="grid-scroll">
          <table className="mgrid">
            <caption className="sr-only">Attendance for {monthLabel(g.month)}, one row per person and one column per day</caption>
            <thead>
              <tr>
                <th scope="col">Name</th>
                {g.days.map((d) => (
                  <th key={d} scope="col" title={g.holidays[d] ?? formatDate(d)}>
                    {Number(d.slice(8))}
                  </th>
                ))}
                <th scope="col">Present</th>
                <th scope="col">Late</th>
                <th scope="col">Half days</th>
                <th scope="col">Left early</th>
                <th scope="col">Absent</th>
                <th scope="col">Leave</th>
                <th scope="col">Hours</th>
              </tr>
            </thead>
            <tbody>
              {g.rows.map((row) => (
                <tr key={row.employeeId}>
                  <th scope="row">
                    <Link href={`/hr/employees/${row.employeeId}?tab=attendance&month=${g.month}`}>{row.name}</Link>
                    {row.corrections > 0 && <span className="sr-only">, {row.corrections} corrections</span>}
                  </th>
                  {row.codes.map((code, i) => {
                    const cls = [row.late[i] ? 'is-late' : code === '½' ? 'c-half' : code ? `c-${code}` : '', row.leftEarly[i] ? 'is-early' : ''].filter(Boolean).join(' ');
                    const note = [row.times[i], row.late[i] ? 'late' : null, row.leftEarly[i] ? 'left early' : null].filter(Boolean).join(', ');
                    return (
                      <td key={g.days[i]} className={cls || undefined} title={note ? `${formatDate(g.days[i]!)}: ${note}` : undefined}>
                        {code || '·'}
                      </td>
                    );
                  })}
                  <td>{row.totals.present}</td>
                  <td>{row.totals.late}</td>
                  <td>{row.totals.halfDays}</td>
                  <td>{row.totals.leftEarly}</td>
                  <td>{row.totals.absent}</td>
                  <td>{row.totals.leavePaid + row.totals.leaveUnpaid}</td>
                  <td>{(row.totals.minutes / 60).toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

const CORRECTION_FILTERS = [
  { key: 'requested', label: 'Waiting' },
  { key: 'approved', label: 'Approved' },
  { key: 'rejected', label: 'Rejected' },
] as const;

async function CorrectionsTab({ sp }: { sp: Sp }) {
  const status = CORRECTION_FILTERS.find((f) => f.key === firstParam(sp.status))?.key ?? 'requested';
  const result = await apiGet<{ corrections: CorrectionView[] }>(`/api/v1/attendance/corrections?status=${status}`);
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  return (
    <section className="card" aria-labelledby="corr-title">
      <div className="card-head">
        <div className="flex flex-col gap-0.5">
          <h2 id="corr-title" className="t-h3">
            Corrections
          </h2>
          <span className="text-[13px] text-ink-3">Requests from your team. The original scans are kept; a correction is laid on top. Nobody decides their own.</span>
        </div>
        <span className="flex flex-wrap gap-2" role="group" aria-label="Which corrections">
          {CORRECTION_FILTERS.map((f) => (
            <Link
              key={f.key}
              href={f.key === 'requested' ? '/hr/attendance?tab=corrections' : `/hr/attendance?tab=corrections&status=${f.key}`}
              className={`btn btn-sm ${f.key === status ? 'btn-primary' : 'btn-outline'}`}
              aria-current={f.key === status ? 'page' : undefined}
            >
              {f.label}
            </Link>
          ))}
        </span>
      </div>
      <CorrectionQueue corrections={result.data.corrections} status={status} />
    </section>
  );
}

async function HolidaysTab({ sp, today, canManage }: { sp: Sp; today: string; canManage: boolean }) {
  const thisYear = Number(today.slice(0, 4));
  const asked = Number.parseInt(firstParam(sp.year), 10);
  const year = asked >= 2020 && asked <= thisYear + 2 ? asked : thisYear;
  const result = await apiGet<{ year: number; holidays: HolidayView[] }>(`/api/v1/attendance/holidays?year=${year}`);
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  return (
    <section className="card" aria-labelledby="hol-title">
      <div className="card-head">
        <div className="flex flex-col gap-0.5">
          <h2 id="hol-title" className="t-h3">
            Public holidays {year}
          </h2>
          <span className="text-[13px] text-ink-3">Nobody is marked absent on these days. Anyone who checks in still gets their hours.</span>
        </div>
        <span className="flex flex-wrap gap-2">
          <Link href={`/hr/attendance?tab=holidays&year=${year - 1}`} className="btn btn-outline btn-sm">
            ‹ {year - 1}
          </Link>
          {year < thisYear + 1 && (
            <Link href={`/hr/attendance?tab=holidays&year=${year + 1}`} className="btn btn-outline btn-sm">
              {year + 1} ›
            </Link>
          )}
        </span>
      </div>
      <HolidayList year={year} holidays={result.data.holidays} canManage={canManage} />
    </section>
  );
}
