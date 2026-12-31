import type { StaffCardView } from '@a1/core/services';
import { StaffIdCard } from '@/components/people/StaffIdCard';
import { LoadError } from '@/components/settings/LoadError';
import { EmptyState } from '@/components/ui/EmptyState';
import { apiGet } from '@/lib/server-api';

export const metadata = { title: 'My ID card' };

/** The signed-in person prints their own staff ID card. */
export default async function MyStaffCardPage() {
  const result = await apiGet<{ card: StaffCardView | null }>('/api/v1/profile/staff-card');
  return (
    <div className="page max-w-240!">
      {!result.ok ? (
        <LoadError status={result.status} body={result.body} />
      ) : result.data.card ? (
        <StaffIdCard card={result.data.card} backHref="/profile" backLabel="Back to my profile" />
      ) : (
        <EmptyState title="You are not on the staff register, so there is no ID card." />
      )}
    </div>
  );
}
