import Link from 'next/link';
import type { ReactNode } from 'react';
import { can } from '@a1/core/auth';
import type { DocumentAccess, DocumentView, EmployeeDetail, EmployeePayView, PeopleOptions, PersonMonth, StaffCardView } from '@a1/core/services';
import { PersonMonthView } from '@/components/attendance/PersonMonthView';
import { DocumentsPanel } from '@/components/people/DocumentsPanel';
import { EmployeeActions } from '@/components/people/EmployeeActions';
import { EmployeeRecord } from '@/components/people/EmployeeRecord';
import { IdentityCard } from '@/components/people/IdentityCard';
import { PayForm } from '@/components/people/PayForm';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { Icon } from '@/components/ui/Icon';
import { rulesSummary } from '@/lib/attendance-labels';
import { firstParam, formatDate, queryString, todayInMonrovia } from '@/lib/format';
import { CONTRACT_LABELS, EMPLOYMENT_STATUS } from '@/lib/people-labels';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Employee — Human Resources' };

const TABS = [
  { key: 'profile', label: 'Profile' },
  { key: 'attendance', label: 'Attendance' },
  { key: 'documents', label: 'Documents' },
  { key: 'pay', label: 'Pay' },
] as const;
type Tab = (typeof TABS)[number]['key'];

/**
 * One staff record, in SmartSchool's layout with canvas parts: the identity
 * card (with the staff QR code) on the left, tabs and the ✎ 🔑 ⋮ icons on the
 * right. Leaves and Timeline wait for leave (P11) and an agreed timeline.
 */
export default async function EmployeePage({ params, searchParams }: PageProps<'/hr/employees/[id]'>) {
  const user = await getMe();
  if (!can(user.permissions, 'view_employees')) return <ForbiddenView bare />;
  const { id } = await params;
  const result = await apiGet<{ employee: EmployeeDetail }>(`/api/v1/employees/${encodeURIComponent(id)}`);
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  const e = result.data.employee;

  const tabs: Tab[] = ['profile'];
  if (can(user.permissions, 'view_attendance_records')) tabs.push('attendance');
  tabs.push('documents');
  if (e.canManagePay) tabs.push('pay');
  const sp = await searchParams;
  const wanted = firstParam(sp.tab) as Tab;
  const tab: Tab = tabs.includes(wanted) ? wanted : 'profile';
  const today = todayInMonrovia();
  const canCards = can(user.permissions, 'manage_attendance_codes');

  // The card (own or HR's) and pay (HR with scope "all") load alongside; a refusal just leaves them out.
  const [card, pay, options] = await Promise.all([
    apiGet<{ card: StaffCardView }>(`/api/v1/employees/${e.id}/staff-card`),
    e.canManagePay ? apiGet<{ pay: EmployeePayView }>(`/api/v1/employees/${e.id}/pay`) : null,
    e.canManage ? apiGet<PeopleOptions>('/api/v1/people/options') : null,
  ]);
  const payView = pay?.ok ? pay.data.pay : null;
  const status = EMPLOYMENT_STATUS[e.status];
  const salary = payView?.salary?.basicSalary ? `${payView.salary.salaryCurrency} ${payView.salary.basicSalary}` : '—';

  // SmartSchool's order. Basic salary only for people who may open Pay (shown while the salary switch is on).
  const rows: [string, ReactNode][] = [
    ['Staff ID', e.staffId],
    ['Role', e.roles.join(', ') || 'No role'],
    ['Designation', e.jobTitle || '—'],
    ['Department', e.department?.name ?? '—'],
    ...(payView ? ([['Basic salary', salary]] as [string, ReactNode][]) : []),
    ['Contract type', CONTRACT_LABELS[e.contract.contractType] ?? e.contract.contractType],
    ['Date of joining', formatDate(e.startDate)],
  ];

  return (
    <>
      <Link href="/hr/employees" className="back">
        <Icon name="back" className="ico ico-sm" />
        All employees
      </Link>
      <div className="profile-grid">
        <IdentityCard
          userId={e.userId}
          name={e.name}
          staffId={e.staffId}
          photoUpdatedAt={e.photoUpdatedAt}
          gender={e.gender}
          badges={
            <>
              <span className={`badge ${status.tone}`}>{status.label}</span>
              {e.isActive && !e.accountActive && <span className="badge b-warning">Account closed</span>}
            </>
          }
          rows={rows}
          card={card.ok ? card.data.card : null}
          cardError={!card.ok && card.status !== 404 ? 'The QR code could not be loaded. Reload the page; if it keeps failing, tell the administrator.' : undefined}
        />
        <div className="stack">
          <EmployeeActions
            employee={e}
            options={options?.ok ? options.data : null}
            canResetPassword={can(user.permissions, 'manage_users') && e.accountActive && e.userId !== user.id}
            canCards={canCards}
          >
            <nav className="tabs" aria-label="Staff record sections">
              {TABS.filter((t) => tabs.includes(t.key)).map((t) => (
                <Link
                  key={t.key}
                  className="tab"
                  href={t.key === 'profile' ? `/hr/employees/${e.id}` : `/hr/employees/${e.id}?tab=${t.key}`}
                  aria-current={t.key === tab ? 'page' : undefined}
                >
                  {t.label}
                </Link>
              ))}
            </nav>
          </EmployeeActions>
          {tab === 'profile' && <EmployeeRecord employee={e} pay={payView} canOpenAccount={can(user.permissions, 'manage_users')} />}
          {tab === 'attendance' && <AttendanceTab employee={e} sp={sp} today={today} />}
          {tab === 'documents' && <DocumentsTab employeeId={e.id} />}
          {tab === 'pay' &&
            (pay?.ok ? (
              <PayForm key={JSON.stringify(pay.data.pay)} employeeId={e.id} name={e.name} pay={pay.data.pay} />
            ) : pay ? (
              <LoadError status={pay.status} body={pay.body} />
            ) : null)}
        </div>
      </div>
    </>
  );
}

type Sp = Record<string, string | string[] | undefined>;

async function AttendanceTab({ employee: e, sp, today }: { employee: EmployeeDetail; sp: Sp; today: string }) {
  const month = firstParam(sp.month);
  const att = await apiGet<{ attendance: PersonMonth & { canCorrect: boolean } }>(
    `/api/v1/employees/${e.id}/attendance${queryString({ month: /^\d{4}-\d{2}$/.test(month) ? month : undefined })}`,
  );
  if (!att.ok) return <LoadError status={att.status} body={att.body} />;
  const a = att.data.attendance;
  const day = firstParam(sp.day);
  const selected = a.days.some((d) => d.day === day) ? day : a.month === today.slice(0, 7) ? today : null;
  return (
    <>
      <p className="text-sm text-ink-3">{rulesSummary(a.rules)}</p>
      <PersonMonthView
        data={a}
        selected={selected}
        today={today}
        basePath={`/hr/employees/${e.id}`}
        params={{ tab: 'attendance' }}
        currentMonth={today.slice(0, 7)}
        log={firstParam(sp.log) === 'attn' ? 'attn' : 'all'}
        correction={a.canCorrect ? { kind: 'direct', employeeId: e.id, name: e.name } : null}
      />
    </>
  );
}

async function DocumentsTab({ employeeId }: { employeeId: number }) {
  const docs = await apiGet<{ documents: DocumentView[]; access: DocumentAccess }>(`/api/v1/employees/${employeeId}/documents`);
  if (!docs.ok) return <LoadError status={docs.status} body={docs.body} />;
  return (
    <DocumentsPanel
      employeeId={employeeId}
      documents={docs.data.documents}
      access={docs.data.access}
      note={docs.data.access.manage ? 'Seen by HR, the person and their supervisor. Contracts: HR and the person only.' : 'Contracts are not shown here.'}
    />
  );
}
