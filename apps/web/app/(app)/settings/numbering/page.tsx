import { can } from '@a1/core/auth';
import type { SequenceView } from '@a1/core/services';
import { monroviaYear } from '@a1/core/settings';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { PageHead } from '@/components/ui/PageHead';
import { apiGet, getMe } from '@/lib/server-api';
import { NumberingTable } from './NumberingTable';

export const metadata = { title: 'Numbering — Settings' };

export default async function NumberingPage() {
  const user = await getMe();
  if (!can(user.permissions, 'manage_company_details')) return <ForbiddenView bare />;
  const result = await apiGet<{ sequences: SequenceView[] }>('/api/v1/settings/numbering');
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;

  return (
    <>
      <PageHead title="Numbering" subtitle="How each kind of record gets its number. Numbers are never reused, even when a record is voided." />
      <div role="note" className="note">
        <span className="badge b-warning flex-none">Needs CEO OK</span>
        <span className="text-ink">
          Invoice and receipt numbers appear on tax records. Change a format only with the CEO’s written, dated OK, logged in
          the Decision Register, and check with a Liberian lawyer or accountant first.
        </span>
      </div>
      <NumberingTable sequences={result.data.sequences} year={monroviaYear(new Date())} />
    </>
  );
}
