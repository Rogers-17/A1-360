'use client';

import { useState } from 'react';
import { initials } from '@/lib/format';

type Props = {
  userId: string;
  name: string;
  /** The photo's last-changed time, used as its cache key; null shows initials without asking the server. */
  photoUpdatedAt?: string | null;
  className?: string;
};

/** A person's photo, or their initials when there is none (or it fails to load). */
export function Avatar({ userId, name, photoUpdatedAt, className = '' }: Props) {
  const [failed, setFailed] = useState(false);
  const showPhoto = Boolean(photoUpdatedAt) && !failed;
  return (
    <span className={`avatar ${className}`} aria-hidden="true">
      {showPhoto ? (
        // A plain <img>: the photo comes from our own API with the session cookie.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/api/v1/people/${userId}/photo?v=${encodeURIComponent(photoUpdatedAt!)}`} alt="" onError={() => setFailed(true)} />
      ) : (
        initials(name)
      )}
    </span>
  );
}
