import Link from 'next/link';
import { can } from '@a1/core/auth';
import type { PolicyView } from '@a1/core/services';
import { LoadError } from '@/components/settings/LoadError';
import { CHECK_IN_RULE_KEYS, PolicyForm } from '@/components/settings/PolicyForm';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { PageHead } from '@/components/ui/PageHead';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Policy — Settings' };

export default async function PolicyPage() {
  const user = await getMe();
  if (!can(user.permissions, 'manage_company_details')) return <ForbiddenView bare />;
  const result = await apiGet<PolicyView>('/api/v1/settings/policy');
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  return (
    <>
      <PageHead title="Policy" />
      <p className="t-sm muted m-0">
        The attendance rules (start time, late rule, left early, half day, one phone, absence email) are set on{' '}
        <Link href="/hr/check-in-codes#rules">HR → Check-in codes</Link>.
      </p>
      <PolicyForm policy={result.data} exclude={CHECK_IN_RULE_KEYS} />
    </>
  );
}
