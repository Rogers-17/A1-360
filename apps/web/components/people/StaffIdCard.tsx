import Link from 'next/link';
import type { StaffCardView } from '@a1/core/services';
import { PrintButton } from '@/components/ui/PrintButton';
import { initials } from '@/lib/format';

/** The printable staff ID card, bank-card size. Only the card prints; the app frame is hidden. */
export function StaffIdCard({ card, backHref, backLabel }: { card: StaffCardView; backHref: string; backLabel: string }) {
  return (
    <>
      <div className="no-print flex flex-wrap items-center gap-2">
        <Link href={backHref} className="btn btn-ghost">
          {backLabel}
        </Link>
        {card.svg && <PrintButton label="Print ID card" />}
      </div>
      {card.svg ? (
        <>
          <article className="idcard" aria-label={`Staff ID card for ${card.name}`}>
            <div className="band">
              {/* eslint-disable-next-line @next/next/no-img-element -- a static file from /public */}
              <img src="/a1-logo-white.png" alt="" />
              <span>A-1 Technical Engineering Solutions</span>
            </div>
            <div className="body">
              <span className="photo" aria-hidden="true">
                {card.photoUpdatedAt ? (
                  // eslint-disable-next-line @next/next/no-img-element -- the photo comes from our own API with the session cookie
                  <img src={`/api/v1/people/${card.userId}/photo?v=${encodeURIComponent(card.photoUpdatedAt)}`} alt="" />
                ) : (
                  initials(card.name)
                )}
              </span>
              <span className="who">
                <strong>{card.name}</strong>
                {card.jobTitle && <span>{card.jobTitle}</span>}
                {card.department && <span>{card.department}</span>}
                <span className="mono">{card.staffId}</span>
              </span>
              {/* The SVG is made on our server by the qrcode library from the signed staff token. */}
              <span className="qr" dangerouslySetInnerHTML={{ __html: card.svg }} />
            </div>
          </article>
          <p className="no-print t-xs muted m-0">
            Card version {card.version}. Print at actual size (100 %). A reissued card replaces this one, which then stops working.
          </p>
        </>
      ) : (
        <div className="alert alert-warning" role="status">
          {card.name}’s employment has ended, so there is no card to print.
        </div>
      )}
    </>
  );
}
