'use client';

import { useState } from 'react';
import { initials } from '@/lib/format';

type Props = {
  userId: string;
  name: string;
  /** The photo's last-changed time, used as its cache key; null shows the fallback without asking the server. */
  photoUpdatedAt?: string | null;
  /** With no photo: a male or female figure (Rogers, 31 Dec 2026). Without a recorded gender: the initials. */
  gender?: 'male' | 'female' | null;
  /** A photo already in hand (the door tablet gets it with the scan, as it has no session). */
  src?: string | null;
  className?: string;
};

/** Stroke figures in a 24 × 24 box: head and shoulders, the female one with longer hair. */
const FIGURE = {
  male: 'M12 12.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM8.2 7.2c1.4.9 4.6 1.2 7.6-.2M4.5 21c0-4.1 3.4-6.5 7.5-6.5s7.5 2.4 7.5 6.5',
  female:
    'M12 12.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM8 8.6C7.6 12 6.8 13.6 5.6 14.4M16 8.6c.4 3.4 1.2 5 2.4 5.8M8.4 7c1.9-.3 4.3-1.4 5.4-3M4.5 21c0-4.1 3.4-6.5 7.5-6.5s7.5 2.4 7.5 6.5',
} as const;

/** A person's photo; otherwise a gender figure; otherwise their initials (also when the photo fails to load). */
export function Avatar({ userId, name, photoUpdatedAt, gender, src, className = '' }: Props) {
  const [failed, setFailed] = useState(false);
  const showPhoto = Boolean(src || photoUpdatedAt) && !failed;
  return (
    <span className={`avatar ${className}`} aria-hidden="true">
      {showPhoto ? (
        // A plain <img>: the photo comes from our own API with the session cookie.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src || `/api/v1/people/${userId}/photo?v=${encodeURIComponent(photoUpdatedAt!)}`} alt="" onError={() => setFailed(true)} />
      ) : gender ? (
        <svg className="figure" viewBox="0 0 24 24">
          <path d={FIGURE[gender]} />
        </svg>
      ) : (
        initials(name)
      )}
    </span>
  );
}
