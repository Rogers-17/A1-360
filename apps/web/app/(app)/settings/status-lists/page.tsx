import Link from 'next/link';
import { can } from '@a1/core/auth';
import type { StatusView } from '@a1/core/services';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { PageHead } from '@/components/ui/PageHead';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Status lists — Settings' };

type Groups = { groups: { kind: StatusView['kind']; label: string; rows: StatusView[] }[] };

export default async function StatusListsPage() {
  const user = await getMe();
  if (!can(user.permissions, 'manage_status_lists')) return <ForbiddenView bare />;
  const result = await apiGet<Groups>('/api/v1/settings/status-options');
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;

  return (
    <>
      <PageHead
        title="Status lists"
        subtitle="The steps tickets and projects move through. Records point to the status itself, so renaming a label never changes history. Statuses are switched off, never deleted."
      />
      {result.data.groups.map((group) => (
        <section key={group.kind} className="card" aria-labelledby={`sl-${group.kind}`}>
          <div className="card-head">
            <h2 id={`sl-${group.kind}`} className="t-h3">
              {group.label}
            </h2>
            <Link href={`/settings/status-lists/new?kind=${group.kind}`} className="btn btn-outline btn-sm">
              New status
            </Link>
          </div>
          {group.rows.length === 0 ? (
            <p className="px-6 py-8 text-center text-sm text-ink-3">No statuses in this list yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="dt" style={{ minWidth: 560 }}>
                <thead>
                  <tr>
                    <th scope="col" style={{ width: 56 }}>
                      Order
                    </th>
                    <th scope="col">What people see</th>
                    <th scope="col">Code</th>
                    <th scope="col">Flags</th>
                    <th scope="col">
                      <span className="sr-only">Edit</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {group.rows.map((row) => (
                    <tr key={row.id} className={row.isActive ? undefined : 'is-retired'}>
                      <td className="mono">{row.position}</td>
                      <td className="font-medium text-ink">{row.label}</td>
                      <td>
                        <span className="mono">{row.code}</span>
                      </td>
                      <td>
                        <span className="flex flex-wrap gap-1.5">
                          {row.isDefault && <span className="badge b-brand no-dot">Where new records start</span>}
                          {row.isTerminal && <span className="badge b-success">Counts as closed</span>}
                          {!row.isActive && <span className="badge">Not offered</span>}
                        </span>
                      </td>
                      <td className="text-right">
                        <Link href={`/settings/status-lists/${row.id}`} className="btn btn-ghost btn-sm" aria-label={`Edit ${row.label}`}>
                          Edit
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}
    </>
  );
}
