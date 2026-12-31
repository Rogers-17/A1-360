import Link from 'next/link';
import { can } from '@a1/core/auth';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { PageHead } from '@/components/ui/PageHead';
import { formatDateTime } from '@/lib/format';
import { apiGet, getMe } from '@/lib/server-api';
import { AuditChanges, type AuditDetails } from './AuditChanges';

export const metadata = { title: 'Audit log' };

type AuditResponse = {
  entries: {
    id: number;
    at: string;
    action: string;
    summary: string;
    actor: { id: string; name: string } | null;
    targetType: string | null;
    targetId: string | null;
    ipAddress: string | null;
    details: AuditDetails | null;
  }[];
  page: number;
  pageSize: number;
  total: number;
  filters: { actions: string[]; actors: { id: string; name: string }[] };
};

const ACTION_LABELS: Record<string, string> = {
  'auth.sign_in': 'Signed in',
  'auth.sign_out': 'Signed out',
  'auth.sign_in_failed': 'Sign-in failed',
  'auth.locked': 'Account locked',
  'auth.password_changed': 'Password changed',
  'auth.session_expired': 'Session ended',
  'user.created': 'User created',
  'user.updated': 'User updated',
  'user.deactivated': 'User deactivated',
  'role.granted': 'Role given',
  'role.revoked': 'Role removed',
  'role.updated': 'Role changed',
  'company.updated': 'Company details changed',
  'policy.changed': 'Policy changed',
  'service_type.created': 'Service type added',
  'service_type.updated': 'Service type changed',
  'question.added': 'Question added',
  'question.moved': 'Question moved',
  'question.retired': 'Question retired',
  'status.created': 'Status added',
  'status.updated': 'Status changed',
  'numbering.changed': 'Numbering changed',
};

const BADGE: Record<string, string> = {
  'auth.sign_in_failed': 'b-warning',
  'auth.locked': 'b-danger',
  'user.deactivated': 'b-danger',
  'auth.password_changed': 'b-success',
  'policy.changed': 'b-warning',
  'numbering.changed': 'b-warning',
  'question.retired': 'b-danger',
};

const FILTER_KEYS = ['action', 'actorId', 'from', 'to'] as const;

export default async function AuditPage({ searchParams }: PageProps<'/settings/audit'>) {
  const user = await getMe();
  if (!can(user.permissions, 'view_audit_log')) return <ForbiddenView bare />;

  const params = await searchParams;
  const query = new URLSearchParams();
  for (const key of [...FILTER_KEYS, 'page'] as const) {
    const value = params[key];
    if (typeof value === 'string' && value) query.set(key, value);
  }
  const result = await apiGet<AuditResponse>(`/api/v1/audit?${query.toString()}`);
  if (!result.ok) {
    if (result.status === 403) return <ForbiddenView bare />;
    return (
      <div className="flex flex-col gap-4">
        <PageHead title="Audit log" subtitle="Every change, approval, sign-in and refused request, with who did it and from where." />
        <div className="alert alert-danger" role="alert">
          {result.body.error.message}{' '}
          <Link href="/settings/audit">Clear the filters</Link>
        </div>
      </div>
    );
  }

  const { entries, page, pageSize, total, filters } = result.data;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const pageHref = (n: number) => {
    const q = new URLSearchParams(query);
    q.set('page', String(n));
    return `/settings/audit?${q.toString()}`;
  };
  const value = (key: (typeof FILTER_KEYS)[number]) => (typeof params[key] === 'string' ? (params[key] as string) : '');

  return (
    <div className="flex flex-col gap-4">
      <PageHead title="Audit log" subtitle="Every change, approval, sign-in and refused request, with who did it and from where." />

      <section className="card">
        <form method="get" className="flex flex-wrap items-end gap-3 border-b border-line px-4 py-3">
          <label className="field min-w-44 flex-1">
            Action
            <select name="action" className="select" defaultValue={value('action')}>
              <option value="">All actions</option>
              {filters.actions.map((a) => (
                <option key={a} value={a}>
                  {ACTION_LABELS[a] ?? a}
                </option>
              ))}
            </select>
          </label>
          <label className="field min-w-44 flex-1">
            Person
            <select name="actorId" className="select" defaultValue={value('actorId')}>
              <option value="">Everyone</option>
              {filters.actors.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            From
            <input type="date" name="from" className="input" defaultValue={value('from')} />
          </label>
          <label className="field">
            To
            <input type="date" name="to" className="input" defaultValue={value('to')} />
          </label>
          <div className="flex gap-2">
            <button type="submit" className="btn btn-primary">
              Filter
            </button>
            <Link href="/settings/audit" className="btn btn-ghost">
              Clear
            </Link>
          </div>
        </form>

        {entries.length === 0 ? (
          <p className="px-6 py-10 text-center text-sm text-ink-3">No entries match these filters.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="dt">
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Person</th>
                  <th scope="col">Action</th>
                  <th scope="col">Details</th>
                  <th scope="col">IP address</th>
                </tr>
              </thead>
              <tbody>
                {entries.map((e) => (
                  <tr key={e.id}>
                    <td>{formatDateTime(e.at)}</td>
                    <td className="font-medium text-ink">{e.actor?.name ?? '—'}</td>
                    <td>
                      <span className={`badge ${BADGE[e.action] ?? 'b-brand'}`}>{ACTION_LABELS[e.action] ?? e.action}</span>
                    </td>
                    <td className="whitespace-normal py-2">
                      {e.summary}
                      {e.details && <AuditChanges details={e.details} />}
                    </td>
                    <td>{e.ipAddress ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line px-4 py-3 text-[13px] text-ink-3">
          <span>
            {total === 0 ? 'No entries' : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)} of ${total}`}
          </span>
          <span className="flex gap-2">
            {page > 1 && (
              <Link className="btn btn-outline btn-sm" href={pageHref(page - 1)}>
                Previous
              </Link>
            )}
            {page < pages && (
              <Link className="btn btn-outline btn-sm" href={pageHref(page + 1)}>
                Next
              </Link>
            )}
          </span>
        </div>
      </section>
    </div>
  );
}
