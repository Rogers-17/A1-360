'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { DocumentView, EmployeeDetail, EmployeeRow } from '@a1/core/services';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import { getJson } from '@/lib/client-api';
import { formatMonthYear, todayInMonrovia } from '@/lib/format';
import { contractBadge, EMPLOYMENT_STATUS } from '@/lib/people-labels';

type Props = { row: EmployeeRow; onClose: () => void };

/**
 * The quick look at one person from the staff list (canvas HR drawer). The row
 * fills the header at once; details and documents come from the same scoped
 * API as the full record. Leave and sick figures wait for leave (P11).
 */
export function EmployeeDrawer({ row, onClose }: Props) {
  const [detail, setDetail] = useState<EmployeeDetail | null>(null);
  const [docs, setDocs] = useState<DocumentView[] | null>(null);
  const [error, setError] = useState('');
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      const [d, files] = await Promise.all([
        getJson<{ employee: EmployeeDetail }>(`/api/v1/employees/${row.id}`),
        getJson<{ documents: DocumentView[] }>(`/api/v1/employees/${row.id}/documents`),
      ]);
      if (!live) return;
      if (d.ok) setDetail(d.data.employee);
      else setError(d.message);
      setDocs(files.ok ? files.data.documents : []);
    })();
    return () => {
      live = false;
    };
  }, [row.id]);

  useEffect(() => {
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const status = EMPLOYMENT_STATUS[row.status];
  const emergency = detail?.emergencyContact;
  const emergencyText = emergency
    ? [emergency.name && (emergency.relationship ? `${emergency.name} (${emergency.relationship})` : emergency.name), emergency.phone].filter(Boolean).join(' · ') || '—'
    : null;

  return (
    <>
      <button type="button" className="scrim" aria-label="Close profile" tabIndex={-1} onClick={onClose} />
      <aside className="drawer w-[min(420px,100vw)]" role="dialog" aria-modal="true" aria-labelledby="pf-title">
        <div className="card-head">
          <span className="inline-flex min-w-0 items-center gap-3">
            <Avatar userId={row.userId} name={row.name} photoUpdatedAt={row.photoUpdatedAt} gender={row.gender} className="size-11 text-[15px]" />
            <span className="flex min-w-0 flex-col">
              <h2 id="pf-title" className="t-h2">
                {row.name}
              </h2>
              {row.jobTitle && <span className="t-sm muted">{row.jobTitle}</span>}
            </span>
          </span>
          <button ref={closeButton} type="button" className="btn btn-ghost btn-icon" aria-label="Close profile" onClick={onClose}>
            <Icon name="close" />
          </button>
        </div>
        <div className="flex flex-1 flex-col gap-5 overflow-y-auto p-5">
          <div className="flex flex-wrap gap-1.5">
            <span className={`badge ${status.tone}`}>{status.label}</span>
            {row.department && <span className="badge b-brand no-dot">{row.department.name}</span>}
          </div>
          {error ? (
            <div className="alert alert-danger" role="alert">
              {error}
            </div>
          ) : !detail ? (
            <div className="flex justify-center py-6" role="status" aria-label="Loading">
              <span className="spinner" />
            </div>
          ) : (
            <dl className="dl">
              <dt>Employee no.</dt>
              <dd>{detail.staffId}</dd>
              <dt>Manager</dt>
              <dd>{detail.supervisor?.name ?? '—'}</dd>
              <dt>Started</dt>
              <dd>{formatMonthYear(detail.startDate)}</dd>
              <dt>Contract</dt>
              <dd>{contractBadge(detail.contract, todayInMonrovia()).label}</dd>
              <dt>Phone</dt>
              <dd>{detail.phone || '—'}</dd>
              <dt>Work email</dt>
              <dd>{detail.email}</dd>
              {emergencyText !== null && (
                <>
                  <dt>Emergency contact</dt>
                  <dd>{emergencyText}</dd>
                </>
              )}
            </dl>
          )}
          {docs && (
            <div className="flex flex-col gap-2">
              <h3 className="t-h3">Documents</h3>
              {docs.length === 0 ? (
                <p className="t-sm muted m-0">No documents yet.</p>
              ) : (
                docs.map((d) => (
                  <a key={d.id} className="t-sm inline-flex items-center gap-2" href={`/api/v1/employees/${row.id}/documents/${d.id}/file`}>
                    <Icon name="doc" className="ico ico-sm" />
                    {d.title || d.typeLabel}
                  </a>
                ))
              )}
            </div>
          )}
        </div>
        <div className="dialog-foot">
          <button type="button" className="btn btn-outline" onClick={onClose}>
            Close
          </button>
          <Link className="btn btn-primary" href={`/hr/employees/${row.id}`}>
            Open full profile
          </Link>
        </div>
      </aside>
    </>
  );
}
