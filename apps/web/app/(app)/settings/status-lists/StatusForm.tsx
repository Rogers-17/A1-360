'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { StatusView } from '@a1/core/services';
import { TextField } from '@/components/ui/Field';
import { patchJson, postJson, type FieldErrors } from '@/lib/client-api';

type Props = { status?: StatusView; kind: StatusView['kind'] };

const KIND_LABEL = { TICKET: 'ticket', PROJECT: 'project' } as const;

/** Create a status, or edit one (kind and code are fixed after creation). */
export function StatusForm({ status, kind }: Props) {
  const router = useRouter();
  const editing = Boolean(status);
  const [code, setCode] = useState(status?.code ?? '');
  const [label, setLabel] = useState(status?.label ?? '');
  const [position, setPosition] = useState(status ? String(status.position) : '');
  const [isDefault, setIsDefault] = useState(status?.isDefault ?? false);
  const [isTerminal, setIsTerminal] = useState(status?.isTerminal ?? false);
  const [isActive, setIsActive] = useState(status?.isActive ?? true);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const wasDefault = status?.isDefault ?? false;

  const submit = async () => {
    setMessage('');
    const local: FieldErrors = {};
    if (!label.trim()) local.label = 'Enter what people see.';
    if (!editing && !/^[a-z0-9_]{2,40}$/.test(code.trim().toLowerCase())) {
      local.code = '2 to 40 lowercase letters, numbers or underscores, like on_hold.';
    }
    setErrors(local);
    if (Object.keys(local).length > 0) return;

    setBusy(true);
    const common = { label, isDefault, isTerminal, ...(position.trim() !== '' ? { position: Number(position) } : {}) };
    const result = editing
      ? await patchJson(`/api/v1/settings/status-options/${status!.id}`, { ...common, isActive })
      : await postJson('/api/v1/settings/status-options', { ...common, kind, code });
    setBusy(false);
    if (!result.ok) {
      setErrors(result.fields);
      if (Object.keys(result.fields).length === 0) setMessage(result.message);
      return;
    }
    router.push('/settings/status-lists');
    router.refresh();
  };

  return (
    <form
      className="card max-w-[720px]"
      aria-label={editing ? 'Edit status' : 'New status'}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="card-head">
        <h2 className="t-h3">{editing ? `Edit ${KIND_LABEL[kind]} status` : `New ${KIND_LABEL[kind]} status`}</h2>
        <Link href="/settings/status-lists" className="btn btn-ghost btn-sm">
          All status lists
        </Link>
      </div>
      {message && (
        <div className="alert alert-danger m-5 mb-0" role="alert">
          {message}
        </div>
      )}
      <div className="fgrid p-5">
        <TextField name="label" label="What people see (required)" value={label} onChange={setLabel} error={errors.label} maxLength={60} placeholder="Waiting for parts" />
        {editing ? (
          <div className="field">
            <span>Short code</span>
            <span className="mono flex h-9 items-center">{code}</span>
            <span className="hint">Used in exports. It can’t change after the status is created.</span>
          </div>
        ) : (
          <TextField
            name="code"
            label="Short code (required)"
            value={code}
            onChange={(v) => setCode(v.toLowerCase())}
            error={errors.code}
            maxLength={40}
            placeholder="waiting_parts"
            hint="Used in exports. It can’t change later."
          />
        )}
        <TextField
          name="position"
          label="Position in the list"
          inputMode="numeric"
          value={position}
          onChange={(v) => setPosition(v.replace(/\D/g, ''))}
          error={errors.position}
          hint={editing ? undefined : 'Leave blank to add it at the end.'}
        />
        <div className="wide flex flex-col gap-3">
          <label className="check-row">
            <input
              type="checkbox"
              className="check"
              checked={isDefault}
              disabled={wasDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
            />
            <span>
              Where new records start
              <span className="hint block">
                {wasDefault
                  ? 'This is the default. To change it, make another status the default.'
                  : 'Making this the default replaces the current default.'}
              </span>
            </span>
          </label>
          <label className="check-row">
            <input type="checkbox" className="check" checked={isTerminal} onChange={(e) => setIsTerminal(e.target.checked)} />
            <span>
              Counts as closed
              <span className="hint block">Records in this status are finished.</span>
            </span>
          </label>
          {editing && (
            <label className="check-row">
              <input
                type="checkbox"
                className="check"
                checked={isActive}
                disabled={wasDefault}
                onChange={(e) => setIsActive(e.target.checked)}
              />
              <span>
                Still offered
                <span className="hint block">
                  {wasDefault
                    ? 'The default must stay offered.'
                    : 'Switching it off keeps it on existing records but stops it being chosen.'}
                </span>
              </span>
            </label>
          )}
        </div>
      </div>
      <div className="dialog-foot">
        <Link href="/settings/status-lists" className="btn btn-outline">
          Cancel
        </Link>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : 'Save status'}
        </button>
      </div>
    </form>
  );
}
