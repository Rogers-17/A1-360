'use client';

/** The sticky "Unsaved changes" bar from the canvas, shown while a form has changes. */
export function SaveBar({
  count,
  busy,
  onDiscard,
  onSave,
}: {
  count: number;
  busy: boolean;
  onDiscard: () => void;
  onSave: () => void;
}) {
  return (
    <div className="savebar" role="region" aria-label="Unsaved changes">
      <span className="text-sm">
        <strong>Unsaved changes</strong>{' '}
        <span className="text-navy-200">
          · {count} {count === 1 ? 'field' : 'fields'} changed
        </span>
      </span>
      <span className="flex gap-2">
        <button type="button" className="btn btn-outline btn-sm" onClick={onDiscard} disabled={busy}>
          Discard
        </button>
        <button type="button" className="btn btn-accent btn-sm" onClick={onSave} disabled={busy}>
          {busy ? 'Saving…' : 'Save changes'}
        </button>
      </span>
    </div>
  );
}
