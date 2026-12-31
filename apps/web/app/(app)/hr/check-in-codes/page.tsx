import Link from 'next/link';
import { can } from '@a1/core/auth';
import type { CodesOverview } from '@a1/core/services';
import { Kpis } from '@/components/attendance/Kpis';
import { PhoneRequests } from '@/components/attendance/PhoneRequests';
import { PrintedCodesPanel } from '@/components/attendance/PrintedCodesPanel';
import { ScreensPanel } from '@/components/attendance/ScreensPanel';
import { LoadError } from '@/components/settings/LoadError';
import { EmptyState } from '@/components/ui/EmptyState';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { PageHead } from '@/components/ui/PageHead';
import { REFUSAL_LABELS, clock, ruleLine } from '@/lib/attendance-labels';
import { todayInMonrovia } from '@/lib/format';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Check-in codes — HR' };

const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const hhmm = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** HR → Check-in codes (canvas QrCodes): door screens, printed codes, the rules in force and today's scans. */
export default async function CheckInCodesPage() {
  const me = await getMe();
  if (!can(me.permissions, 'manage_attendance_codes')) return <ForbiddenView bare />;
  const result = await apiGet<CodesOverview>('/api/v1/attendance/codes/overview');
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  const o = result.data;
  const k = o.kpis;
  const rules = o.rules;
  const canEditPolicy = can(me.permissions, 'manage_company_details');

  return (
    <>
      {/* Canvas subtitle without its GPS clause: GPS check-in is deferred, so it is not claimed here. */}
      <PageHead
        title="Check-in codes and screens"
        subtitle="How staff check in: the reception screen’s changing code, or a printed code when there is no screen."
      />
      <Kpis
        label="Today"
        items={[
          { label: 'Door screen scans', value: k.doorScans },
          { label: 'Printed code scans', value: k.printedScans },
          { label: 'Late arrivals', value: k.late },
          { label: 'Refused scans', value: k.refused },
          { label: 'Screens online', value: `${k.screensOnline} of ${k.screens}` },
        ]}
      />
      {o.phoneRequests.length > 0 && <PhoneRequests requests={o.phoneRequests} />}
      <ScreensPanel screens={o.screens} />
      <PrintedCodesPanel codes={o.printedCodes} today={todayInMonrovia()} />

      <section className="card" aria-labelledby="rules-title">
        <div className="card-head">
          <div className="flex flex-col gap-0.5">
            <h2 id="rules-title" className="t-h3">
              Rules in force
            </h2>
            <span className="text-[13px] text-ink-3">Set in Settings → Policy; a change needs the CEO’s written approval, logged in the Decision Register.</span>
          </div>
          {canEditPolicy && (
            <Link href="/settings/policy" className="btn btn-outline btn-sm">
              Open policy settings
            </Link>
          )}
        </div>
        <dl className="dl p-5">
          <dt>Lateness</dt>
          <dd>{ruleLine(rules)}</dd>
          <dt>Left early</dt>
          <dd>
            {rules.workdayEndMinutes === null ? 'Not judged.' : `Checking out before ${hhmm(rules.workdayEndMinutes)} on a working day.`}
            {rules.dayRulesDraft && ' (draft)'}
          </dd>
          <dt>Half day</dt>
          <dd>
            {rules.halfDayMinutes === null
              ? 'Only when HR or a supervisor marks it.'
              : `Under ${rules.halfDayMinutes / 60} hours worked, once checked out; HR or a supervisor can also mark it. Counts as 0.5 days present in the payroll CSV (pay rule awaiting the CEO’s written approval).`}
          </dd>
          <dt>Rest days</dt>
          <dd>
            {rules.restDays === null ? 'Not set: every day counts as a working day.' : rules.restDays.length === 0 ? 'None' : rules.restDays.map((d) => WEEKDAYS[d]).join(', ')}
            {rules.restDaysDraft && ' (draft)'}
          </dd>
          <dt>One phone each</dt>
          <dd>
            {rules.onePhone
              ? 'On: each person checks in from one phone; a new phone needs HR to move it.'
              : 'Off: any phone works, but one phone can check in only one person a day.'}
          </dd>
          <dt>Absence email</dt>
          <dd>{rules.absenceEmailAt ? `Sent to supervisors and HR at ${rules.absenceEmailAt} on working days.` : 'Off.'}</dd>
          <dt>Location</dt>
          <dd>Not checked. Door screens rely on the changing code; printed codes work anywhere until stopped or expired.</dd>
        </dl>
      </section>

      <section className="card" aria-labelledby="log-title">
        <div className="card-head">
          <div className="flex flex-col gap-0.5">
            <h2 id="log-title" className="t-h3">
              Today’s scans
            </h2>
            <span className="text-[13px] text-ink-3">Every attempt, refused ones included. “Phone” is a short tag to tell phones apart; it does not identify the phone.</span>
          </div>
        </div>
        {o.scans.length === 0 ? (
          <EmptyState title="No scans yet today." />
        ) : (
          <>
            <div className="table-wide overflow-x-auto">
              <table className="dt" style={{ minWidth: 760 }}>
                <thead>
                  <tr>
                    <th scope="col">Time</th>
                    <th scope="col">Name</th>
                    <th scope="col">Result</th>
                    <th scope="col">How</th>
                    <th scope="col">Where</th>
                    <th scope="col">Phone</th>
                  </tr>
                </thead>
                <tbody>
                  {o.scans.map((s) => (
                    <tr key={s.id}>
                      <td className="mono">{clock(s.at)}</td>
                      <td>
                        {s.name} <span className="text-ink-3 mono text-xs">{s.staffId}</span>
                      </td>
                      <td>{s.result === 'accepted' ? <span className="chip ok">{s.kind === 'out' ? 'Out' : 'In'}</span> : <span className="chip bad">{REFUSAL_LABELS[s.refusedReason ?? ''] ?? 'Refused'}</span>}</td>
                      <td>{s.method ?? '—'}</td>
                      <td>{s.where ?? '—'}</td>
                      <td className="mono">{s.device ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul className="rcards">
              {o.scans.map((s) => (
                <li key={s.id} className="rcard">
                  <span className="mono text-sm">{clock(s.at)}</span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="person-name">{s.name}</span>
                    <span className="person-sub">{[s.method, s.where].filter(Boolean).join(' · ') || s.staffId}</span>
                  </span>
                  {s.result === 'accepted' ? <span className="chip ok">{s.kind === 'out' ? 'Out' : 'In'}</span> : <span className="chip bad">{REFUSAL_LABELS[s.refusedReason ?? ''] ?? 'Refused'}</span>}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </>
  );
}
