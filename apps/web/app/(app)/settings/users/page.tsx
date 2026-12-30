import Link from 'next/link';
import { can } from '@a1/core/auth';
import type { UserRow } from '@a1/core/services';
import { LoadError } from '@/components/settings/LoadError';
import { EmptyState } from '@/components/ui/EmptyState';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { Pager } from '@/components/ui/Pager';
import { firstParam, formatDateTime, initials, queryString, roleLabel } from '@/lib/format';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Users — Settings' };

type Page = { rows: UserRow[]; total: number; page: number; pageSize: number };
const STATUSES = [
  { value: 'active', label: 'Active' },
  { value: 'inactive', label: 'Deactivated' },
  { value: 'all', label: 'Everyone' },
] as const;

export default async function UsersPage({ searchParams }: PageProps<'/settings/users'>) {
  const user = await getMe();
  if (!can(user.permissions, 'manage_users')) return <ForbiddenView bare />;
  const sp = await searchParams;
  const q = firstParam(sp.q).slice(0, 100);
  const status = STATUSES.some((s) => s.value === firstParam(sp.status)) ? firstParam(sp.status) : 'active';
  const page = Math.max(1, Number.parseInt(firstParam(sp.page), 10) || 1);
  const result = await apiGet<Page>(`/api/v1/users${queryString({ q, status, page })}`);
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  const { rows, total, pageSize } = result.data;

  return (
    <>
      <p className="text-sm text-ink-3">
        Everyone who can sign in to A1 360, and the roles that decide what they see. Accounts are deactivated, never
        deleted, so their history stays.
      </p>
      <section className="card" aria-labelledby="users-title">
        <div className="card-head">
          <h2 id="users-title" className="t-h3">
            Users
          </h2>
          <Link href="/settings/users/new" className="btn btn-primary btn-sm">
            New user
          </Link>
        </div>
        <form className="toolbar" method="get" role="search" aria-label="Find users">
          <label className="field grow">
            Search
            <input className="input" type="search" name="q" defaultValue={q} placeholder="Name or email" maxLength={100} />
          </label>
          <label className="field">
            Show
            <select className="select" name="status" defaultValue={status}>
              {STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className="btn btn-outline">
            Search
          </button>
        </form>
        {rows.length === 0 ? (
          <EmptyState title={q ? 'Nobody matches that search.' : 'No accounts here.'}>
            {q && <Link href="/settings/users">Clear the search</Link>}
          </EmptyState>
        ) : (
          <>
            <div className="table-wide overflow-x-auto">
              <table className="dt" style={{ minWidth: 720 }}>
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Roles</th>
                    <th scope="col">Staff ID</th>
                    <th scope="col">Last sign-in</th>
                    <th scope="col">Status</th>
                    <th scope="col">
                      <span className="sr-only">Open</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id} className={row.isActive ? undefined : 'is-retired'}>
                      <td>
                        <span className="person">
                          <span className="avatar" aria-hidden="true">
                            {initials(row.name)}
                          </span>
                          <span className="flex min-w-0 flex-col">
                            <span className="person-name">{row.name}</span>
                            <span className="person-sub">{row.email}</span>
                          </span>
                        </span>
                      </td>
                      <td>{roleLabel(row.roles)}</td>
                      <td className="mono">{row.staffId ?? '—'}</td>
                      <td>{row.lastSignInAt ? formatDateTime(row.lastSignInAt) : 'Never'}</td>
                      <td>{row.isActive ? <span className="badge b-success">Active</span> : <span className="badge">Deactivated</span>}</td>
                      <td className="text-right">
                        <Link href={`/settings/users/${row.id}`} className="btn btn-ghost btn-sm" aria-label={`Open ${row.name}`}>
                          Open
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="rcards">
              {rows.map((row) => (
                <Link key={row.id} href={`/settings/users/${row.id}`} className="rcard">
                  <span className="avatar" aria-hidden="true">
                    {initials(row.name)}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="person-name">{row.name}</span>
                    <span className="person-sub">{roleLabel(row.roles)}</span>
                  </span>
                  {!row.isActive && <span className="badge">Deactivated</span>}
                </Link>
              ))}
            </div>
          </>
        )}
        <Pager basePath="/settings/users" page={result.data.page} pageSize={pageSize} total={total} params={{ q, status }} />
      </section>
    </>
  );
}
