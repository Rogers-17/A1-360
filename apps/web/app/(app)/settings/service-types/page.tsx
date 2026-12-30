import Link from 'next/link';
import { can } from '@a1/core/auth';
import type { ServiceTypeSummary } from '@a1/core/services';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Service types — Settings' };

export default async function ServiceTypesPage() {
  const user = await getMe();
  if (!can(user.permissions, 'manage_service_types')) return <ForbiddenView bare />;
  const result = await apiGet<{ serviceTypes: ServiceTypeSummary[] }>('/api/v1/settings/service-types');
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  const rows = result.data.serviceTypes;

  return (
    <section className="card" aria-labelledby="st-title">
      <div className="card-head">
        <div>
          <h2 id="st-title" className="t-h3">
            Service types
          </h2>
          <p className="text-sm text-ink-3">
            The kinds of work A-1 does. Each has the assessment questions a technician answers on site.
          </p>
        </div>
        <Link href="/settings/service-types/new" className="btn btn-primary">
          New service type
        </Link>
      </div>
      {rows.length === 0 ? (
        <div className="px-6 py-10 text-center">
          <h3 className="t-h3">No service types yet</h3>
          <p className="mt-1 text-sm text-ink-3">Add the kinds of work A-1 does, then their assessment questions.</p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="dt" style={{ minWidth: 640 }}>
            <thead>
              <tr>
                <th scope="col">Service</th>
                <th scope="col">Code</th>
                <th scope="col">Active questions</th>
                <th scope="col">Offered on new tickets</th>
                <th scope="col">
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td className="font-medium text-ink">{row.name}</td>
                  <td>
                    <span className="mono">{row.code}</span>
                  </td>
                  <td>
                    {row.activeQuestions === 0 ? <span className="badge b-warning">None yet</span> : row.activeQuestions}
                  </td>
                  <td>{row.isActive ? <span className="badge b-success">Offered</span> : <span className="badge">Not offered</span>}</td>
                  <td className="text-right">
                    <Link href={`/settings/service-types/${row.id}`} className="btn btn-ghost btn-sm" aria-label={`Open ${row.name}`}>
                      Open
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
