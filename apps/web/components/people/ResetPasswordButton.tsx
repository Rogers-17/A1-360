'use client';

import { useState } from 'react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Icon } from '@/components/ui/Icon';
import { postJson } from '@/lib/client-api';

/**
 * The 🔑 "Reset password" icon on a staff profile: the same temporary password
 * as Settings → Users, with the same rules (the server refuses another
 * administrator, or someone holding permissions you don't hold). The page
 * shows the password once, through onIssued.
 */
export function ResetPasswordButton({ userId, name, onIssued }: { userId: string; name: string; onIssued: (password: string) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (reason: string) => {
    setError('');
    setBusy(true);
    const result = await postJson<{ temporaryPassword: string }>(`/api/v1/users/${userId}/temporary-password`, { reason });
    setBusy(false);
    if (!result.ok) return setError(result.fields.reason ?? result.message);
    setOpen(false);
    onIssued(result.data.temporaryPassword);
  };

  return (
    <>
      <button
        type="button"
        className="btn btn-ghost btn-icon"
        aria-label="Reset password"
        title="Reset password"
        onClick={() => {
          setError('');
          setOpen(true);
        }}
      >
        <Icon name="key" />
      </button>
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
