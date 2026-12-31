import { notFound } from 'next/navigation';
import { can } from '@a1/core/auth';
import type { StaffCardView } from '@a1/core/services';
import { StaffIdCard } from '@/components/people/StaffIdCard';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Print ID card — Human Resources' };

/** HR prints someone's staff ID card (manage_attendance_codes; the API checks it too). */
export default async function PrintStaffCardPage({ params }: PageProps<'/hr/employees/[id]/card'>) {
  const me = await getMe();
  if (!can(me.permissions, 'manage_attendance_codes')) return <ForbiddenView bare />;
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) notFound();
  const result = await apiGet<{ card: StaffCardView }>(`/api/v1/employees/${id}/staff-card`);
  if (!result.ok) {
    if (result.status === 404) notFound();
    return <LoadError status={result.status} body={result.body} />;
  }
  return <StaffIdCard card={result.data.card} backHref={`/hr/employees/${id}`} backLabel="Back to the record" />;
}
