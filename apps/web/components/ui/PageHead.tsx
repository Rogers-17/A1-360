import type { ReactNode } from 'react';

type Props = {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Buttons on the right, as the canvas puts them. */
  actions?: ReactNode;
  /** Shown above the title, e.g. a "‹ All employees" link. */
  back?: ReactNode;
};

/** The canvas page header: h1, a short line under it, buttons on the right. */
export function PageHead({ title, subtitle, actions, back }: Props) {
  return (
    <div className="flex flex-col gap-2">
      {back}
      <div className="page-head">
        <div className="min-w-0">
          <h1 className="t-h1">{title}</h1>
          {subtitle && <p className="t-sm muted">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  );
}
