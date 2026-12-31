import Link from 'next/link';
import { notFound } from 'next/navigation';
import { can } from '@a1/core/auth';
import type { PrintSheet } from '@a1/core/services';
import { LoadError } from '@/components/settings/LoadError';
import { ForbiddenView } from '@/components/ui/ForbiddenView';
import { PrintButton } from '@/components/ui/PrintButton';
import { formatDate } from '@/lib/format';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'Print check-in code — HR' };

/** The A4 sheet for a printed code. Only the sheet prints; the app frame is hidden. */
export default async function PrintCodePage({ params }: PageProps<'/hr/check-in-codes/print/[id]'>) {
  const me = await getMe();
  if (!can(me.permissions, 'manage_attendance_codes')) return <ForbiddenView bare />;
  const { id } = await params;
  if (!/^\d{1,9}$/.test(id)) notFound();
  const result = await apiGet<{ sheet: PrintSheet }>(`/api/v1/attendance/printed-codes/${id}/sheet`);
  if (!result.ok) {
    if (result.status === 404) notFound();
    return <LoadError status={result.status} body={result.body} />;
  }
  const s = result.data.sheet;

  return (
    <>
      <div className="no-print flex flex-wrap items-center gap-2">
        <Link href="/hr/check-in-codes" className="btn btn-ghost">
          Back to check-in codes
        </Link>
        <PrintButton label="Print this sheet" />
        {s.status !== 'active' && <span className="chip bad">{s.status === 'stopped' ? 'This code is stopped' : 'This code has expired'}</span>}
      </div>
      <article className="sheet card" aria-label="Printable check-in code">
        <p className="t-label">A-1 Technical Engineering Solutions</p>
        <h2 className="t-h1">Check in here</h2>
        <p className="text-lg">{s.place}</p>
        {/* The SVG is made on our server by the qrcode library from our own link; no user text goes into it. */}
        <div className="qr" dangerouslySetInnerHTML={{ __html: s.svg }} />
        <p className="text-base">Open your phone’s camera, point it at the code, then tap the link. Sign in to A1 360 if asked.</p>
        <p className="text-sm text-ink-3">
          Works until {formatDate(s.validUntil)} · version {s.version}
        </p>
        <p className="text-xs text-ink-3">Check in only for yourself. Do not photograph or share this code.</p>
      </article>
    </>
  );
}
