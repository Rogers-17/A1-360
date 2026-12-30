export type AuditDetails = {
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  reason?: string | null;
};

const show = (value: unknown): string => {
  if (value === null || value === undefined || value === '') return '(empty)';
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
};

/** "Show changes": each changed field as before → after, plus the reason. No script needed (<details>). */
export function AuditChanges({ details }: { details: AuditDetails }) {
  const keys = [...new Set([...Object.keys(details.before ?? {}), ...Object.keys(details.after ?? {})])];
  if (keys.length === 0 && !details.reason) return null;
  return (
    <details className="mt-1 text-[13px]">
      <summary className="cursor-pointer text-link">Show changes</summary>
      <dl className="mt-1 grid grid-cols-[max-content_1fr] gap-x-3 gap-y-0.5">
        {keys.map((key) => (
          <div key={key} className="contents">
            <dt className="text-ink-3">{key}</dt>
            <dd className="break-words">
              {details.before && key in details.before ? show(details.before[key]) : '(none)'} →{' '}
              <span className="font-medium text-ink">{details.after && key in details.after ? show(details.after[key]) : '(none)'}</span>
            </dd>
          </div>
        ))}
        {details.reason && (
          <div className="contents">
            <dt className="text-ink-3">reason</dt>
            <dd className="break-words">{details.reason}</dd>
          </div>
        )}
      </dl>
    </details>
  );
}
