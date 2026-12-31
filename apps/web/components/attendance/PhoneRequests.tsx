'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { CodesOverview } from '@a1/core/services';
import { Toast } from '@/components/ui/Toast';
import { postJson } from '@/lib/client-api';
import { formatDateTime, initials } from '@/lib/format';

/** Canvas Check-in codes → "Phone change requests": move someone's check-in to a new phone, or decline. */
export function PhoneRequests({ requests }: { requests: CodesOverview['phoneRequests'] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState<{ id: number; message: string } | null>(null);
  const [toast, setToast] = useState('');

  const decide = async (id: number, name: string, decision: 'move' | 'decline') => {
    setBusyId(id);
    setError(null);
    const result = await postJson(`/api/v1/attendance/phone-requests/${id}/${decision}`, {});
    setBusyId(null);
    if (!result.ok) return setError({ id, message: result.message });
    setToast(decision === 'move' ? `${name} can check in from the new phone.` : `${name}’s request was declined.`);
    router.refresh();
  };

  return (
    <section className="card" aria-labelledby="rq-t">
      <div className="card-head">
        <h2 id="rq-t" className="t-h3">
          Phone change requests
        </h2>
        <span className="count">{requests.length}</span>
      </div>
      {requests.length === 0 ? (
        <p className="t-sm muted m-0 px-5 py-3.5">No requests waiting.</p>
      ) : (
        requests.map((r) => (
          <div key={r.id} className="req">
            <span className="avatar" aria-hidden="true">
              {initials(r.name)}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <strong className="t-sm">
                {r.name}
                {r.staffId && ` · ${r.staffId}`}
              </strong>
              <span className="t-xs muted">Asked {formatDateTime(r.createdAt)}. Check they really changed phones.</span>
              {error?.id === r.id && (
                <span className="err" role="alert">
                  {error.message}
                </span>
              )}
            </span>
            <button type="button" className="btn btn-outline btn-sm" disabled={busyId !== null} onClick={() => void decide(r.id, r.name, 'decline')}>
              Decline
            </button>
            <button type="button" className="btn btn-secondary btn-sm" disabled={busyId !== null} onClick={() => void decide(r.id, r.name, 'move')}>
              Move
            </button>
          </div>
        ))
      )}
      {toast && <Toast message={toast} onClose={() => setToast('')} />}
    </section>
  );
}
