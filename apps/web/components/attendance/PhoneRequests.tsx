'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { CodesOverview } from '@a1/core/services';
import { Toast } from '@/components/ui/Toast';
import { postJson } from '@/lib/client-api';
import { formatDateTime } from '@/lib/format';

/** Requests to move someone's check-in to a new phone (only asked for while the one-phone rule is on). */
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
    <section className="card" aria-labelledby="phones-title">
      <div className="card-head">
        <div className="flex flex-col gap-0.5">
          <h2 id="phones-title" className="t-h3">
            New phone requests
          </h2>
          <span className="text-[13px] text-ink-3">Check the person really changed phones before moving their check-in.</span>
        </div>
      </div>
      <ul>
        {requests.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3 last:border-b-0">
            <span className="flex min-w-0 flex-1 flex-col gap-0.5">
              <span className="font-medium">
                {r.name}
                {r.staffId && <span className="badge no-dot mono ml-2">{r.staffId}</span>}
              </span>
              <span className="text-xs text-ink-3">Asked {formatDateTime(r.createdAt)}</span>
              {error?.id === r.id && (
                <span className="err" role="alert">
                  {error.message}
                </span>
              )}
            </span>
            <span className="flex gap-2">
              <button type="button" className="btn btn-outline btn-sm" disabled={busyId !== null} onClick={() => decide(r.id, r.name, 'decline')}>
                Decline
              </button>
              <button type="button" className="btn btn-primary btn-sm" disabled={busyId !== null} onClick={() => decide(r.id, r.name, 'move')}>
                Move to new phone
              </button>
            </span>
          </li>
        ))}
      </ul>
      {toast && <Toast message={toast} onClose={() => setToast('')} />}
    </section>
  );
}
