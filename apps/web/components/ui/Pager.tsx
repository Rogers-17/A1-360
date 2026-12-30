import Link from 'next/link';
import { queryString } from '@/lib/format';

type Props = {
  basePath: string;
  page: number;
  pageSize: number;
  total: number;
  /** The current filters, kept on the next and previous links. */
  params?: Record<string, string | number | undefined>;
  noun?: string;
};

/** "21–40 of 63" with previous and next links (works without JavaScript). */
export function Pager({ basePath, page, pageSize, total, params = {}, noun = 'people' }: Props) {
  if (total === 0) return null;
  const first = (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);
  const href = (p: number) => `${basePath}${queryString({ ...params, page: p > 1 ? p : undefined })}`;
  return (
    <nav className="pager" aria-label="Pages">
      <span>
        {first}–{last} of {total} {noun}
      </span>
      {total > pageSize && (
        <span className="flex gap-2">
          {page > 1 ? (
            <Link className="btn btn-outline btn-sm" href={href(page - 1)} rel="prev">
              Previous
            </Link>
          ) : (
            <span className="btn btn-outline btn-sm" aria-disabled="true" style={{ opacity: 0.45 }}>
              Previous
            </span>
          )}
          {last < total ? (
            <Link className="btn btn-outline btn-sm" href={href(page + 1)} rel="next">
              Next
            </Link>
          ) : (
            <span className="btn btn-outline btn-sm" aria-disabled="true" style={{ opacity: 0.45 }}>
              Next
            </span>
          )}
        </span>
      )}
    </nav>
  );
}
