import Link from 'next/link';
import { Icon } from './Icon';

/** The 403 page: shown when a signed-in user opens a screen they may not use. */
export function ForbiddenView({ bare = false }: { bare?: boolean }) {
  return (
    <div className={bare ? '' : 'page'}>
      <div className="card mx-auto mt-10 flex max-w-md flex-col items-center gap-3 p-10 text-center">
        <span className="grid size-12 place-items-center rounded-full bg-navy-50 text-navy-900">
          <Icon name="lock" className="ico ico-lg" />
        </span>
        <p className="t-label">Error 403</p>
        <h1 className="t-h1">You don&apos;t have access to this page</h1>
        <p className="text-sm text-ink-3">
          Your role does not include this screen. If you need it for your work, ask an Admin to add the permission to
          your role.
        </p>
        <Link href="/" className="btn btn-primary mt-2">
          Go to Home
        </Link>
      </div>
    </div>
  );
}
