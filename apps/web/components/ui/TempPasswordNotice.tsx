'use client';

import { useState } from 'react';

/**
 * The one time a temporary password is shown. It is not emailed and cannot be
 * shown again: the person who made it hands it over in person or by phone.
 */
export function TempPasswordNotice({ name, password }: { name: string; password: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="flex flex-col gap-3" role="status">
      <p className="text-sm text-ink-2">
        Temporary password for <strong>{name}</strong>. Give it to them in person or by phone. It is shown only now, and
        they choose their own password the first time they sign in.
      </p>
      <div className="temp-pw">
        <span className="mono flex-1">{password}</span>
        <button type="button" className="btn btn-outline btn-sm" onClick={copy}>
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
      <p className="hint">Don’t send it by email or chat, and don’t write it down where others can see it.</p>
    </div>
  );
}
