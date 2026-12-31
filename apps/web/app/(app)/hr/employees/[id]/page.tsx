import { can } from '@a1/core/auth';
import type { DocumentAccess, DocumentView, EmployeeDetail, EmployeePayView, PeopleOptions, PersonMonth } from '@a1/core/services';
import { PersonMonthView } from '@/components/attendance/PersonMonthView';
import { DocumentsPanel } from '@/components/people/DocumentsPanel';
import { EmployeeHeader, type EmployeeTab } from '@/components/people/EmployeeHeader';
import { EmployeeRecord } from '@/components/people/EmployeeRecord';
import { PayForm } from '@/components/people/PayForm';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { rulesSummary } from '@/lib/attendance-labels';
import { firstParam, queryString, todayInMonrovia } from '@/lib/format';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Employee — HR' };

export default async function EmployeePage({ params, searchParams }: PageProps<'/hr/employees/[id]'>) {
  const user = await getMe();
  if (!can(user.permissions, 'view_employees')) return <ForbiddenView bare />;
  const { id } = await params;
  const result = await apiGet<{ employee: EmployeeDetail }>(`/api/v1/employees/${encodeURIComponent(id)}`);
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  const employee = result.data.employee;

  const tabs: EmployeeTab[] = ['overview'];
  if (can(user.permissions, 'view_attendance_records')) tabs.push('attendance');
  tabs.push('documents');
  if (employee.canManagePay) tabs.push('pay');
  const sp = await searchParams;
  const wanted = firstParam(sp.tab) as EmployeeTab;
  const tab: EmployeeTab = tabs.includes(wanted) ? wanted : 'overview';
  const today = todayInMonrovia();
  const header = <EmployeeHeader employee={employee} tab={tab} tabs={tabs} today={today} />;

  if (tab === 'attendance') {
    const month = firstParam(sp.month);
    const att = await apiGet<{ attendance: PersonMonth & { canCorrect: boolean } }>(
      `/api/v1/employees/${employee.id}/attendance${queryString({ month: /^\d{4}-\d{2}$/.test(month) ? month : undefined })}`,
    );
    if (!att.ok) {
      return (
        <>
          {header}
          <LoadError status={att.status} body={att.body} />
        </>
      );
    }
    const a = att.data.attendance;
    const day = firstParam(sp.day);
    const selected = a.days.some((d) => d.day === day) ? day : a.month === today.slice(0, 7) ? today : null;
    return (
      <>
        {header}
        <p className="text-sm text-ink-3">{rulesSummary(a.rules)}</p>
        <PersonMonthView
          data={a}
          selected={selected}
          basePath={`/hr/employees/${employee.id}`}
          params={{ tab: 'attendance' }}
          currentMonth={today.slice(0, 7)}
          correction={a.canCorrect ? { kind: 'direct', employeeId: employee.id, name: employee.name } : null}
        />
      </>
    );
  }

  if (tab === 'documents') {
    const docs = await apiGet<{ documents: DocumentView[]; access: DocumentAccess }>(`/api/v1/employees/${employee.id}/documents`);
    return (
      <>
        {header}
        {docs.ok ? (
          <DocumentsPanel
            employeeId={employee.id}
            documents={docs.data.documents}
            access={docs.data.access}
            note={docs.data.access.manage ? 'Seen by HR, the person and their supervisor. Contracts: HR and the person only.' : 'Contracts are not shown here.'}
          />
        ) : (
          <LoadError status={docs.status} body={docs.body} />
        )}
      </>
    );
  }

  if (tab === 'pay') {
    const pay = await apiGet<{ pay: EmployeePayView }>(`/api/v1/employees/${employee.id}/pay`);
    return (
      <>
        {header}
        {pay.ok ? <PayForm key={JSON.stringify(pay.data.pay)} employeeId={employee.id} name={employee.name} pay={pay.data.pay} /> : <LoadError status={pay.status} body={pay.body} />}
      </>
    );
  }

  const options = employee.canManage ? await apiGet<PeopleOptions>('/api/v1/people/options') : null;
  if (options && !options.ok) return <LoadError status={options.status} body={options.body} />;
  return (
    <>
      {header}
      <EmployeeRecord
        key={`${employee.id}-${employee.isActive}`}
        employee={employee}
        options={options?.ok ? options.data : null}
        canOpenAccount={can(user.permissions, 'manage_users')}
        canResetPassword={can(user.permissions, 'manage_users') && employee.accountActive && employee.userId !== user.id}
      />
    </>
  );
}
