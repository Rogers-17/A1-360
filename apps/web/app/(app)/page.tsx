import Link from 'next/link';
import { can as canDo, type PermissionCode } from '@a1/core/auth';
import type { CorrectionView, MyAttendance, RollCall } from '@a1/core/services';
import { StatusBadge } from '@/components/attendance/StatusChip';
import { Icon } from '@/components/ui/Icon';
import { clock12 } from '@/lib/attendance-labels';
import { roleLabel } from '@/lib/format';
import { exceptionsToday, greeting, headerActions, hrKpis, longDate, personalFigures, personalKpis, quickActions, type Kpi } from '@/lib/home';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Home' };

const TONE: Record<Kpi['tone'], string> = { ok: 'kpi-ok', warn: 'kpi-warn', bad: 'kpi-bad', mut: '' };

/**
 * Home (canvas RoleHome.dc.html): greeting, the role's figures, today's
 * exceptions for HR, the indigo "Me" panel and quick actions. Real data only;
 * every number comes from the API within the viewer's permissions and scope.
 */
export default async function HomePage() {
  const user = await getMe();
  const can = (code: string) => canDo(user.permissions, code as PermissionCode);
  const now = new Date();

  const [mine, today, corrections] = await Promise.all([
    can('clock_in_out') ? apiGet<{ attendance: MyAttendance }>('/api/v1/attendance/me') : null,
    can('view_attendance_records') ? apiGet<RollCall>('/api/v1/attendance/today') : null,
    can('correct_attendance') ? apiGet<{ corrections: CorrectionView[] }>('/api/v1/attendance/corrections?status=requested') : null,
  ]);
  const attendance = mine?.ok ? mine.data.attendance : null;
  const notOnRegister = mine && !mine.ok ? mine.body.error.message : null;
  const rollCall = today?.ok ? today.data : null;
  const waiting = corrections?.ok ? corrections.data.corrections.length : null;

  const onRegister = attendance !== null;
  const me = attendance ? personalFigures(attendance) : null;
  const kpis = rollCall ? hrKpis(rollCall, waiting) : attendance ? personalKpis(attendance) : [];
  const exceptions = rollCall ? exceptionsToday(rollCall.rows) : null;
  const actions = quickActions(can, onRegister);
  const buttons = headerActions(can, onRegister);
  const firstName = user.name.replace(/[[\]]/g, '').split(' ')[0];

  const summary = rollCall
    ? `${rollCall.counts.in} of ${rollCall.counts.total - rollCall.counts.out} in today · ${rollCall.counts.late} late · ${rollCall.counts.absent} not in yet`
    : me
      ? me.checkedIn
        ? `You’re checked in: ${me.today.toLowerCase()}`
        : 'You haven’t checked in today'
      : 'Everything you can use in A1 360 starts here';

  return (
    <div className="page">
      <div className="page-head">
        <div className="flex flex-col gap-1.5">
          <span className="role-tag">{roleLabel(user.roles)}</span>
          <h1 className="t-h1">
            {greeting(now)}, {firstName}
          </h1>
          <p className="t-sm muted m-0">
            {longDate(now)} · {summary}
          </p>
        </div>
        {(buttons.primary || buttons.secondary) && (
          <div className="home-actions">
            {buttons.secondary && (
              <Link href={buttons.secondary.href} className="btn btn-outline">
                {buttons.secondary.label}
              </Link>
            )}
            {buttons.primary && (
              <Link href={buttons.primary.href} className="btn btn-primary">
                {buttons.primary.label}
              </Link>
            )}
          </div>
        )}
      </div>

      {kpis.length > 0 && (
        <div className="grid-kpi home-kpis">
          {kpis.map((k) => (
            <Link key={k.label} href={k.href ?? '#'} className={`card kpi kpi-link ${TONE[k.tone]}`}>
              <span className="t-label">{k.label}</span>
              <span className="t-num">{k.value}</span>
              <span className="t-xs kpi-note">{k.note}</span>
            </Link>
          ))}
        </div>
      )}

      <div className={exceptions ? 'split' : 'home-single'}>
        {exceptions && rollCall && (
          <div className="stack">
            <section className="card" aria-labelledby="exc">
              <div className="card-head">
                <h2 id="exc" className="t-h3">
                  Attendance exceptions today <span className="count">{exceptions.length}</span>
                </h2>
                <Link href="/hr/attendance" className="t-sm">
                  Attendance
                </Link>
              </div>
              {exceptions.length === 0 ? (
                <p className="t-sm muted m-0 px-5 py-4">No exceptions so far today.</p>
              ) : (
                <>
                  <div className="tscroll cardable">
                    <table className="dt" style={{ minWidth: 560 }}>
                      <thead>
                        <tr>
                          <th scope="col">Employee</th>
                          <th scope="col">Department</th>
                          <th scope="col">Status</th>
                          <th scope="col" className="num">
                            Time
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {exceptions.map((r) => (
                          <tr key={r.employeeId}>
                            <th scope="row">
                              <Link href={`/hr/employees/${r.employeeId}?tab=attendance`}>{r.name}</Link>
                            </th>
                            <td>{r.department ?? '—'}</td>
                            <td>
                              <span className="inline-flex flex-wrap gap-1">
                                <StatusBadge status={r.shown} />
                                {r.leftEarly && <span className="badge b-warning">Left early</span>}
                              </span>
                            </td>
                            <td className="num">{r.firstIn ? clock12(r.firstIn) : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <div className="rcards">
                    {exceptions.map((r) => (
                      <Link key={r.employeeId} href={`/hr/employees/${r.employeeId}?tab=attendance`} className="rcard rcard-col">
                        <span className="flex justify-between gap-2">
                          <span className="t-body font-semibold">{r.name}</span>
                          <StatusBadge status={r.shown} />
                        </span>
                        <span className="t-sm muted">{[r.department, r.firstIn ? `in ${clock12(r.firstIn)}` : null, r.leftEarly ? 'left early' : null].filter(Boolean).join(' · ')}</span>
                      </Link>
                    ))}
                  </div>
                </>
              )}
            </section>
          </div>
        )}

        <div className="stack">
          <section className="home-self" aria-labelledby="me">
            <div className="flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- the small static logo; no image optimisation needed */}
              <img src="/a1-logo-white.png" alt="" width={36} height={36} className="size-9 flex-none object-contain" />
              <div className="flex min-w-0 flex-col">
                <h2 id="me" className="t-h3 text-white">
                  Me
                </h2>
                {attendance && (
                  <span className="t-xs home-self-sub">
                    {[attendance.employee.staffId, attendance.employee.department].filter(Boolean).join(' · ')}
                  </span>
                )}
              </div>
            </div>
            {me ? (
              <>
                <div className="home-self-grid">
                  <div>
                    <span className="t-xs home-self-sub">Today</span>
                    <strong className={me.checkedIn ? '' : 'hl'}>{me.today}</strong>
                  </div>
                  <div>
                    <span className="t-xs home-self-sub">On time, {me.month}</span>
                    <strong>
                      {me.onTime} of {me.worked}
                    </strong>
                  </div>
                  <div>
                    <span className="t-xs home-self-sub">Late this month</span>
                    <strong>{me.late}</strong>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {!me.checkedIn && (
                    <Link href="/check-in" className="btn btn-accent btn-sm">
                      Check in
                    </Link>
                  )}
                  <Link href="/attendance" className="btn btn-sm home-self-btn">
                    My attendance
                  </Link>
                  <Link href="/profile/card" className="btn btn-sm home-self-btn">
                    Staff card
                  </Link>
                </div>
              </>
            ) : (
              <>
                <p className="t-sm m-0 text-white/85">{notOnRegister ?? 'Your own attendance and records show here once you’re on the staff register.'}</p>
                <div className="flex flex-wrap gap-2">
                  <Link href="/profile" className="btn btn-sm home-self-btn">
                    My profile
                  </Link>
                </div>
              </>
            )}
          </section>

          <section className="card" aria-labelledby="qa">
            <div className="card-head">
              <h2 id="qa" className="t-h3">
                Quick actions
              </h2>
            </div>
            <div className="home-qa">
              {actions.map((a) => (
                <Link key={a.href} href={a.href} className="qa">
                  <span>{a.label}</span>
                  <Icon name="chevron" className="ico ico-sm" />
                </Link>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
