import type { ReactNode } from 'react';
import { code128Svg } from '@a1/core/people';
import type { StaffCardView } from '@a1/core/services';
import { Avatar } from '@/components/ui/Avatar';

type Props = {
  userId: string;
  name: string;
  staffId: string;
  photoUpdatedAt: string | null;
  gender: 'male' | 'female' | null;
  badges?: ReactNode;
  /** Label and value rows in SmartSchool's order (Staff ID, Role, Designation, Department, Basic salary, Contract type, Date of joining). */
  rows: [label: string, value: ReactNode][];
  /** The signed staff QR code, when the viewer may see it (their own card, or HR). */
  card: StaffCardView | null;
  /** Why the QR code is missing when it should be there (the card request failed). */
  cardError?: string;
  footer?: ReactNode;
  /** h1 on the staff record; h2 where the page already has its own h1 (My profile). */
  heading?: 'h1' | 'h2';
};

/**
 * The left-hand identity card of a staff profile, listed as SmartSchool lists
 * it: photo, name, then label and value rows ending with the barcode and the
 * QR code. The barcode holds the plain staff ID and is never accepted for
 * check-in; the QR code holds the signed staff token.
 */
export function IdentityCard({ userId, name, staffId, photoUpdatedAt, gender, badges, rows, card, cardError, footer, heading: Heading = 'h1' }: Props) {
  const barcode = code128Svg(staffId);
  return (
    <section className="card id-card" aria-label={`${name}, identity`}>
      <Avatar userId={userId} name={name} photoUpdatedAt={photoUpdatedAt} gender={gender} className="id-photo" />
      <div className="flex flex-col items-center gap-1.5">
        <Heading className="t-h2">{name}</Heading>
        {badges && <span className="flex flex-wrap justify-center gap-1.5">{badges}</span>}
      </div>
      <dl className="id-rows">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
        {barcode && (
          <div>
            <dt>Barcode</dt>
            <dd className="code">
              {/* Drawn by our own Code 128 encoder from the staff ID; no markup from user input. */}
              <span className="barcode" role="img" aria-label={`Barcode for ${staffId}`} dangerouslySetInnerHTML={{ __html: barcode }} />
              <span className="mono text-xs font-semibold">{staffId}</span>
            </dd>
          </div>
        )}
        {(card?.svg || cardError) && (
          <div>
            <dt>QR code</dt>
            <dd className="code">
              {card?.svg ? (
                // Made on our server by the qrcode library from the signed staff token.
                <span className="qr" role="img" aria-label={`Staff QR code for ${staffId}`} dangerouslySetInnerHTML={{ __html: card.svg }} />
              ) : (
                <span className="t-xs text-danger">{cardError}</span>
              )}
            </dd>
          </div>
        )}
      </dl>
      {footer}
    </section>
  );
}
