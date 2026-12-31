import type { PersonMonth } from '@a1/core/services';
import { EmptyState } from '@/components/ui/EmptyState';
import { REFUSAL_LABELS, clock, hours } from '@/lib/attendance-labels';
import { formatDate, formatDateTime } from '@/lib/format';
import { CorrectionForm } from './CorrectionForm';
import { Kpis } from './Kpis';
import { MonthCalendar } from './MonthCalendar';
import { StatusChip } from './StatusChip';

type Props = {
  data: PersonMonth;
  selected: string | null;
  basePath: string;
  params?: Record<string, string>;
  currentMonth: string;
  correction: { kind: 'request' } | { kind: 'direct'; employeeId: number; name: string } | null;
};

/** One person's month: totals, calendar, the chosen day, corrections and every scan (MyAttendance and the record's Attendance tab). */
export function PersonMonthView({ data, selected, basePath, params, currentMonth, correction }: Props) {
  const t = data.totals;
  const day = selected ? data.days.find((d) => d.day === selected) : undefined;
  const dayScans = selected ? data.scans.filter((s) => s.at.slice(0, 10) === selected) : [];
  const dayCorrections = selected ? data.corrections.filter((c) => c.day === selected) : [];
  const correctable = dayScans.filter((s) => s.result === 'accepted' && !s.voided).map((s) => ({ id: s.id, kind: s.kind, at: s.correctedTo ?? s.at }));
  return (
    <>
      <Kpis
        label="This month"
        items={[
          { label: 'Days present', value: t.present },
          { label: 'Late arrivals', value: t.late },
          { label: 'Half days', value: t.halfDays },
          { label: 'Left early', value: t.leftEarly },
          { label: 'Days absent', value: t.absent },
          { label: 'On leave', value: t.leavePaid + t.leaveUnpaid },
          { label: 'Hours worked', value: (t.minutes / 60).toFixed(1) },
        ]}
      />
      <MonthCalendar month={data.month} days={data.days} selected={selected} basePath={basePath} params={params} currentMonth={currentMonth} />

      {day && (
        <section className="card" aria-labelledby="day-title">
          <div className="card-head">
            <h2 id="day-title" className="t-h3">
              {formatDate(day.day)}
            </h2>
            <span className="flex flex-wrap gap-1.5">
              <StatusChip status={day.status} />
              {day.late && day.status !== 'late' && <span className="chip warn">Late</span>}
              {day.leftEarly && <span className="chip warn">Left early</span>}
              {day.noCheckOut && <span className="chip bad">No check-out</span>}
              {day.workedOnLeave && <span className="chip warn">Worked while on leave</span>}
              {day.holidayName && <span className="chip">{day.holidayName}</span>}
            </span>
          </div>
          <dl className="dl p-5">
            <dt>First in</dt>
            <dd>{clock(day.firstIn)}</dd>
            <dt>Last out</dt>
            <dd>{day.stillIn ? 'Still in' : clock(day.lastOut)}</dd>
            <dt>Hours</dt>
            <dd>{hours(day.minutes)}</dd>
            <dt>Scans</dt>
            <dd>
              {dayScans.length === 0
                ? 'None'
                : dayScans
                    .slice()
                    .reverse()
                    .map((s) => (
                      <span key={s.id} className="block">
                        {clock(s.at)} · {s.result === 'refused' ? `Refused (${REFUSAL_LABELS[s.refusedReason ?? ''] ?? s.refusedReason})` : s.kind === 'out' ? 'Check-out' : 'Check-in'}
                        {s.method && ` · ${s.method}`}
                        {s.place && `, ${s.place}`}
                        {s.voided && ' · removed by a correction'}
                        {s.correctedTo && ` · corrected to ${clock(s.correctedTo)}`}
                        {s.lateReason && <span className="hint block">Late: {s.lateReason}</span>}
                      </span>
                    ))}
            </dd>
            {dayCorrections.length > 0 && (
              <>
                <dt>Corrections</dt>
                <dd>
                  {dayCorrections.map((c) => (
                    <span key={c.id} className="block">
                      {c.typeLabel}
                      {c.newTime && ` at ${clock(c.newTime)}`} · <CorrectionStatus status={c.status} />
                      {c.rejectReason && <span className="hint block">{c.rejectReason}</span>}
                    </span>
                  ))}
                </dd>
              </>
            )}
          </dl>
          {correction && day.status !== 'upcoming' && day.status !== 'not_employed' && (
            <CorrectionForm key={day.day} day={day.day} scans={correctable} mode={correction} />
          )}
        </section>
      )}
      {!day && <p className="text-sm text-ink-3">Choose a day to see its scans{correction ? ' or to correct it' : ''}.</p>}

      <section className="card" aria-labelledby="corr-title">
        <div className="card-head">
          <h2 id="corr-title" className="t-h3">
            Corrections this month
          </h2>
        </div>
        {data.corrections.length === 0 ? (
          <EmptyState title="No corrections this month." />
        ) : (
          <ul>
            {data.corrections.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-line px-5 py-3 last:border-b-0">
                <span className="min-w-0 flex-1 text-sm">
                  <span className="font-medium">{formatDate(c.day)}</span> · {c.typeLabel}
                  {c.newTime && ` at ${clock(c.newTime)}`} · {c.reasonLabel}
                  {c.note && <span className="hint block">{c.note}</span>}
                  {c.rejectReason && <span className="hint block">Rejected: {c.rejectReason}</span>}
                </span>
                <span className="text-xs text-ink-3">
                  {c.decidedBy ? `${c.decidedBy}, ${formatDateTime(c.decidedAt!)}` : `asked ${formatDateTime(c.createdAt)}`}
                </span>
                <CorrectionStatus status={c.status} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}

export function CorrectionStatus({ status }: { status: 'requested' | 'approved' | 'rejected' }) {
  const map = { requested: ['Waiting', 'warn'], approved: ['Approved', 'ok'], rejected: ['Rejected', 'bad'] } as const;
  return <span className={`chip ${map[status][1]}`}>{map[status][0]}</span>;
}
