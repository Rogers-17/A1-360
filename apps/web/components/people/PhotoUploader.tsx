'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { Avatar } from '@/components/ui/Avatar';
import { deleteJson, putFile } from '@/lib/client-api';

const MAX_BYTES = 8 * 1024 * 1024;
const TYPES = ['image/jpeg', 'image/png', 'image/webp'];

/** Your photo: upload (cropped square on the server) or remove. Colleagues see it once signed in. */
export function PhotoUploader({ userId, name, photoUpdatedAt }: { userId: string; name: string; photoUpdatedAt: string | null }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const upload = async (file: File) => {
    setError('');
    if (!TYPES.includes(file.type)) return setError('Use a JPEG, PNG or WebP photo.');
    if (file.size > MAX_BYTES) return setError('That photo is over 8 MB. Try a smaller one.');
    setBusy(true);
    const result = await putFile('/api/v1/profile/photo', file);
    setBusy(false);
    if (!result.ok) return setError(result.message);
    router.refresh();
  };

  const remove = async () => {
    setError('');
    setBusy(true);
    const result = await deleteJson('/api/v1/profile/photo');
    setBusy(false);
    if (!result.ok) return setError(result.message);
    router.refresh();
  };

  return (
    <>
      <Avatar userId={userId} name={name} photoUpdatedAt={photoUpdatedAt} className="avatar-lg" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <h2 className="t-h3">Photo</h2>
        <p className="text-[13px] text-ink-3">A clear photo of your face helps colleagues and customers recognise you. JPEG, PNG or WebP, up to 8 MB. It is cropped to a square.</p>
        <div className="flex flex-wrap gap-2">
          <input
            ref={input}
            type="file"
            accept={TYPES.join(',')}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void upload(file);
            }}
          />
          <button type="button" className="btn btn-outline" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? 'Working…' : photoUpdatedAt ? 'Change photo' : 'Upload photo'}
          </button>
          {photoUpdatedAt && (
            <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => void remove()}>
              Remove
            </button>
          )}
        </div>
        {error && (
          <span className="err" role="alert">
            {error}
          </span>
        )}
      </div>
    </>
  );
}
