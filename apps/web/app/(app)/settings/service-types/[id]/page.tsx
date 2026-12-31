import { can } from '@a1/core/auth';
import type { ServiceTypeDetail } from '@a1/core/services';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { PageHead } from '@/components/ui/PageHead';
import { apiGet, getMe } from '@/lib/server-api';
import { AddQuestionForm } from '../AddQuestionForm';
import { QuestionSet } from '../QuestionSet';
import { ServiceTypeForm } from '../ServiceTypeForm';

export const metadata = { title: 'Service type — Settings' };

export default async function ServiceTypePage({ params }: PageProps<'/settings/service-types/[id]'>) {
  const user = await getMe();
  if (!can(user.permissions, 'manage_service_types')) return <ForbiddenView bare />;
  const { id } = await params;
  const result = await apiGet<{ serviceType: ServiceTypeDetail }>(`/api/v1/settings/service-types/${encodeURIComponent(id)}`);
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  const serviceType = result.data.serviceType;

  return (
    <>
      <PageHead title="Service types" />
      <div>
        <h2 className="t-h2">{serviceType.name}: assessment questions</h2>
        <p className="text-sm text-ink-3">
          This is the form a technician fills in on site. Retiring a question never changes an answer already recorded.
        </p>
      </div>
      <ServiceTypeForm key={serviceType.id} serviceType={serviceType} />
      <QuestionSet serviceType={serviceType} />
      <AddQuestionForm serviceTypeId={serviceType.id} />
    </>
  );
}
