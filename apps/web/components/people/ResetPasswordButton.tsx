'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { TempPasswordNotice } from '@/components/ui/TempPasswordNotice';
import { postJson } from '@/lib/client-api';

/**
 * "Reset password" on a staff record: the same temporary password as
 * Settings → Users, with the same rules (the server refuses another
 * administrator, or someone holding permissions you don't hold).
 */
export function ResetPasswordButton({ userId, name }: { userId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [password, setPassword] = useState<string | null>(null);

  const run = async (reason: string) => {
    setError('');
    setBusy(true);
    const result = await postJson<{ temporaryPassword: string }>(`/api/v1/users/${userId}/temporary-password`, { reason });
    setBusy(false);
    if (!result.ok) return setError(result.fields.reason ?? result.message);
    setOpen(false);
    setPassword(result.data.temporaryPassword);
  };

  return (
    <>
      {password ? (
        <div className="mt-2">
          <TempPasswordNotice name={name} password={password} />
        </div>
      ) : (
        <button type="button" className="btn btn-outline btn-sm mt-2" onClick={() => (setError(''), setOpen(true))}>
          Reset password
        </button>
      )}
      <ConfirmDialog
        open={open}
        title={`Reset ${name}’s password?`}
        body="Their current password stops working and they are signed out everywhere. You get a temporary password, shown once, to hand over in person; they choose their own when they sign in."
        confirmLabel="Make temporary password"
        askReason="required"
        busy={busy}
        error={error}
        onConfirm={(reason) => void run(reason)}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}
