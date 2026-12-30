import type { ReactNode } from 'react';

/** What a list shows when nothing matches. */
export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <strong className="text-ink">{title}</strong>
      {children}
    </div>
  );
}
