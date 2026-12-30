'use client';

import { useEffect } from 'react';
import { Icon } from './Icon';

/** A short "done" message in the corner (canvas toast). Closes itself after 6 s. */
export function Toast({ title = 'Done', message, onClose }: { title?: string; message: string; onClose: () => void }) {
  useEffect(() => {
    const timer = window.setTimeout(onClose, 6000);
    return () => window.clearTimeout(timer);
  }, [message, onClose]);

  return (
    <div role="status" className="toast">
      <span className="bar" aria-hidden="true" />
      <span className="flex flex-1 flex-col gap-0.5">
        <strong className="text-sm">{title}</strong>
        <span className="text-[13px] text-ink-3">{message}</span>
      </span>
      <button type="button" className="btn btn-ghost btn-icon btn-sm" aria-label="Dismiss" onClick={onClose}>
        <Icon name="close" className="ico ico-sm" />
      </button>
    </div>
  );
}
