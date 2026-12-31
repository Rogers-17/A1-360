import type { ReactNode } from 'react';
import type { StaffCardView } from '@a1/core/services';
import { Avatar } from '@/components/ui/Avatar';

type Props = {
  userId: string;
  name: string;
  photoUpdatedAt: string | null;
  badges?: ReactNode;
  /** Label and value rows, in SmartSchool's order (Staff ID, Role, Job title, Department, Contract type, Date joined…). */
  rows: [label: string, value: ReactNode][];
  /** The staff QR code, when the viewer may see it (their own card, or HR). */
  card: StaffCardView | null;
  footer?: ReactNode;
  /** h1 on the staff record; h2 where the page already has its own h1 (My profile). */
  heading?: 'h1' | 'h2';
};

/** The left-hand identity card of a staff profile (SmartSchool's layout, in canvas parts). */
export function IdentityCard({ userId, name, photoUpdatedAt, badges, rows, card, footer, heading: Heading = 'h1' }: Props) {
  return (
    <section className="card id-card" aria-label={`${name}, identity`}>
      <Avatar userId={userId} name={name} photoUpdatedAt={photoUpdatedAt} className="avatar-lg" />
      <div className="flex flex-col items-center gap-1.5">
        <Heading className="t-h2">{name}</Heading>
        {badges && <span className="flex flex-wrap justify-center gap-1.5">{badges}</span>}
      </div>
      <dl className="dl">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {card?.svg && (
        <div className="qr">
          {/* The SVG is made on our server by the qrcode library from the signed staff token; no user text goes into it as markup. */}
          <div role="img" aria-label={`Staff QR code for ${card.staffId}`} dangerouslySetInnerHTML={{ __html: card.svg }} />
          <span className="mono text-sm font-semibold">{card.staffId}</span>
        </div>
      )}
      {footer}
    </section>
  );
}
