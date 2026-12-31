import Link from 'next/link';
import { can } from '@a1/core/auth';
import type { CodesOverview, PolicyView, ScanLogRow } from '@a1/core/services';
import { AttendanceEmails } from '@/components/attendance/AttendanceEmails';
import { PhoneRequests } from '@/components/attendance/PhoneRequests';
import { MakePrintedCode, PrintedCodesPanel } from '@/components/attendance/PrintedCodesPanel';
import { ScreensPanel } from '@/components/attendance/ScreensPanel';
import { LoadError } from '@/components/settings/LoadError';
import { CHECK_IN_RULE_KEYS, PolicyForm } from '@/components/settings/PolicyForm';
import { Icon } from '@/components/ui/Icon';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { PageHead } from '@/components/ui/PageHead';
import { REFUSAL_LABELS, clock12, minutes12, ruleLine } from '@/lib/attendance-labels';
import { firstParam, todayInMonrovia } from '@/lib/format';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Check-in codes — Human Resources' };

/** Today's scans chips (canvas: All · Door code · Printed code · Refused, plus Staff card for the door tablets' card reader; Site GPS comes later). */
const CHIPS = [
  { key: '', label: 'All' },
  { key: 'door', label: 'Door code' },
  { key: 'printed', label: 'Printed code' },
  { key: 'card', label: 'Staff card' },
  { key: 'refused', label: 'Refused' },
] as const;
type ChipKey = (typeof CHIPS)[number]['key'];
const MATCH: Record<Exclude<ChipKey, ''>, (s: ScanLogRow) => boolean> = {
  door: (s) => s.result === 'accepted' && s.methodKey === 'door_screen',
  printed: (s) => s.result === 'accepted' && s.methodKey === 'printed_code',
  card: (s) => s.result === 'accepted' && s.methodKey === 'staff_card',
  refused: (s) => s.result === 'refused',
};

const resultOf = (s: ScanLogRow) =>
  s.result === 'accepted'
    ? { label: s.kind === 'out' ? 'Checked out' : 'Checked in', cls: 'b-success' }
    : { label: `Refused: ${(REFUSAL_LABELS[s.refusedReason ?? ''] ?? 'not accepted').toLowerCase()}`, cls: 'b-danger' };
const deviceOf = (s: ScanLogRow) => `${s.methodKey === 'staff_card' ? 'Card reader' : s.device ? `Phone ··${s.device}` : 'Unknown phone'} · ${s.where ?? '—'}`;

/** HR → Check-in codes (canvas CheckInCodes): door screens, printable codes, the rules, phone changes and today's scans. */
export default async function CheckInCodesPage({ searchParams }: PageProps<'/hr/check-in-codes'>) {
  const me = await getMe();
  if (!can(me.permissions, 'manage_attendance_codes')) return <ForbiddenView bare />;
  const canEditRules = can(me.permissions, 'manage_company_details');
  const [result, policy] = await Promise.all([apiGet<CodesOverview>('/api/v1/attendance/codes/overview'), canEditRules ? apiGet<PolicyView>('/api/v1/settings/policy') : null]);
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  const o = result.data;
  const k = o.kpis;
  const rules = o.rules;
  const l = rules.lateness;
  const offline = o.screens.filter((s) => s.offlineMinutes !== null);
  const anyDraft = (l.judged && rules.latenessDraft) || ((rules.workdayEndMinutes !== null || rules.halfDayMinutes !== null) && rules.dayRulesDraft);

  const asked = firstParam((await searchParams).scans);
  const chip = (CHIPS.find((c) => c.key === asked)?.key ?? '') as ChipKey;
  const scans = chip ? o.scans.filter(MATCH[chip]) : o.scans;

  return (
    <>
      {/* Canvas subtitle without its GPS clause: GPS check-in is deferred, so it is not claimed here. */}
      <PageHead
        title="Check-in codes and screens"
        subtitle="How staff check in: the reception screen’s changing code, or a printed code when there is no screen."
        actions={
          <>
            <Link href="/door" className="btn btn-outline" target="_blank" rel="noopener">
              Open the door screen
            </Link>
            <MakePrintedCode codes={o.printedCodes} today={todayInMonrovia()} />
          </>
        }
      />
      <div className="grid-kpi">
        <div className="card kpi">
          <span className="t-label">Checked in today</span>
          <span className="t-num">{k.checkedIn.total}</span>
          <span className="t-xs muted">
            Door code {k.checkedIn.door} · Printed code {k.checkedIn.printed}
            {k.checkedIn.card > 0 && <> · Staff card {k.checkedIn.card}</>}
          </span>
        </div>
        <div className="card kpi">
          <span className="t-label">Late today</span>
          <span className="t-num">{k.late}</span>
          {l.judged && <span className="t-xs font-semibold text-warning">First check-in after {minutes12(l.startMinutes + l.graceMinutes)}</span>}
        </div>
        <div className="card kpi">
          <span className="t-label">Door screens online</span>
          <span className="t-num">
            {k.screensOnline} of {k.screens}
          </span>
          {offline.length > 0 && (
            <span className="t-xs font-semibold text-warning">
              {offline[0]!.name} offline{offline.length > 1 ? ` (+${offline.length - 1} more)` : ''}
            </span>
          )}
        </div>
        <div className="card kpi">
          <span className="t-label">Phone changes waiting</span>
          <span className="t-num">{k.phoneRequests}</span>
          <span className="t-xs muted">Only HR can move an account to a new phone</span>
        </div>
      </div>

      <div className="split">
        <div className="stack">
          <ScreensPanel screens={o.screens} />
          <PrintedCodesPanel codes={o.printedCodes} />
        </div>
        <aside className="stack">
          <section className="card" aria-labelledby="ru-t" id="rules">
            <div className="card-head">
              <h2 id="ru-t" className="t-h3">
                Rules
              </h2>
              {anyDraft && <span className="badge b-warning">Draft</span>}
            </div>
            {policy?.ok ? (
              <PolicyForm policy={policy.data} only={CHECK_IN_RULE_KEYS} variant="card" />
            ) : policy && !policy.ok ? (
              <LoadError status={policy.status} body={policy.body} />
            ) : (
              <>
                <div className="rule">
                  <span className="t-sm font-semibold">Late rule</span>
                  <span className="t-sm muted-2">
                    {l.judged ? `Work starts ${minutes12(l.startMinutes)}. A first check-in after ${minutes12(l.startMinutes + l.graceMinutes)} is late.` : ruleLine(rules)}
                  </span>
                  {l.judged && rules.latenessDraft && <span className="t-xs font-semibold text-warning">Draft: needs the CEO’s written, dated OK, logged in the Decision Register.</span>}
                </div>
                <div className="rule">
                  <span className="t-sm font-semibold">Left early and half day</span>
                  <span className="t-sm muted-2">
                    {rules.workdayEndMinutes === null ? 'Leaving early is not judged.' : `Checking out before ${minutes12(rules.workdayEndMinutes)} on a working day shows as left early.`}{' '}
                    {rules.halfDayMinutes === null ? 'A half day is only marked by HR or a supervisor.' : `Under ${rules.halfDayMinutes / 60} hours worked is a half day (0.5 days present in the payroll CSV).`}
                  </span>
                </div>
                <div className="rule">
                  <span className="t-sm font-semibold">Tie each account to one phone: {rules.onePhone ? 'on' : 'off'}</span>
                  <span className="t-sm muted-2">
                    {rules.onePhone
                      ? 'An account checks in only from the phone it was first used on, so nobody can check in for a colleague. A new phone needs HR to move it.'
                      : 'Any phone works, but one phone can check in only one person a day.'}
                  </span>
                </div>
                <div className="rule">
                  <span className="t-sm font-semibold">Absence email</span>
                  <span className="t-sm muted-2">{rules.absenceEmailAt ? `Supervisors get a list of who has not checked in at ${rules.absenceEmailAt} on working days.` : 'Off.'}</span>
                </div>
                <p className="t-xs muted m-0 px-5 pb-3.5">Only someone who can change company policy can edit these.</p>
              </>
            )}
          </section>
          <AttendanceEmails emails={o.emails} absenceAt={rules.absenceEmailAt} />
          <PhoneRequests requests={o.phoneRequests} />
        </aside>
      </div>

      <section className="card" aria-labelledby="log-t">
        <div className="toolbar">
          <h2 id="log-t" className="t-h3 mr-auto">
            Today’s scans
          </h2>
          <div className="segwrap">
            <div className="seg" role="group" aria-label="Show">
              {CHIPS.map((c) => (
                <Link key={c.key || 'all'} href={c.key ? `/hr/check-in-codes?scans=${c.key}` : '/hr/check-in-codes'} aria-current={chip === c.key ? 'page' : undefined} scroll={false}>
                  {c.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
        {scans.length === 0 ? (
          <div className="empty">
            <span className="halo">
              <Icon name="check" className="ico ico-lg" />
            </span>
            <h3 className="t-h3">{chip ? 'No scans of this kind today' : 'No scans yet today'}</h3>
            {chip && (
              <Link href="/hr/check-in-codes" className="btn btn-outline btn-sm" scroll={false}>
                Show all scans
              </Link>
            )}
          </div>
        ) : (
          <>
            <div className="tscroll cardable">
              <table className="dt" style={{ minWidth: 860 }}>
                <thead>
                  <tr>
                    <th scope="col">Time</th>
                    <th scope="col">Person</th>
                    <th scope="col">Method</th>
                    <th scope="col">Device and place</th>
                    <th scope="col">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {scans.map((s) => {
                    const r = resultOf(s);
                    return (
                      <tr key={s.id}>
                        <td>{clock12(s.at)}</td>
                        <th scope="row">{s.name}</th>
                        <td>{s.method ?? '—'}</td>
                        <td>{deviceOf(s)}</td>
                        <td>
                          <span className={`badge ${r.cls}`}>{r.label}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="rcards">
              {scans.map((s) => {
                const r = resultOf(s);
                return (
                  <div key={s.id} className="rcard rcard-col">
                    <span className="flex justify-between gap-2">
                      <strong className="t-sm">
                        {clock12(s.at)} · {s.name}
                      </strong>
                      <span className={`badge ${r.cls}`}>{r.label}</span>
                    </span>
                    <span className="t-xs muted">
                      {s.method ?? '—'} · {deviceOf(s)}
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </section>
      <p className="t-xs muted m-0">
        Showing {scans.length} of today’s scans{o.scans.length >= 200 ? ' (the latest 200)' : ''}. “Phone ··” is a short tag to tell phones apart; it does not identify the phone.
      </p>
    </>
  );
}
