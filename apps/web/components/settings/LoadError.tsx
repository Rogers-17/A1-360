import { ForbiddenView } from '@/components/ui/ForbiddenView';
import type { ApiError } from '@/lib/server-api';

/** What a Settings section shows when its data can't be loaded. */
export function LoadError({ status, body }: { status: number; body: ApiError }) {
  if (status === 403) return <ForbiddenView bare />;
  return (
    <div className="alert alert-danger" role="alert">
      {status === 404 ? 'This item does not exist (it may have been removed).' : body.error.message}
    </div>
  );
}
