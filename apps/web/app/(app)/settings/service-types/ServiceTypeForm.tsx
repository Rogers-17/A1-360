'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import type { ServiceTypeDetail } from '@a1/core/services';
import { Field, TextField } from '@/components/ui/Field';
import { Toast } from '@/components/ui/Toast';
import { patchJson, postJson, type FieldErrors } from '@/lib/client-api';

type Props = { serviceType?: ServiceTypeDetail };

/** Create a service type, or edit one (the code is fixed after creation). */
export function ServiceTypeForm({ serviceType }: Props) {
  const router = useRouter();
  const editing = Boolean(serviceType);
  const [code, setCode] = useState(serviceType?.code ?? '');
  const [name, setName] = useState(serviceType?.name ?? '');
  const [description, setDescription] = useState(serviceType?.description ?? '');
  const [position, setPosition] = useState(serviceType ? String(serviceType.position) : '');
  const [isActive, setIsActive] = useState(serviceType?.isActive ?? true);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const closeToast = useCallback(() => setToast(''), []);

  const submit = async () => {
    setMessage('');
    const local: FieldErrors = {};
    if (!name.trim()) local.name = 'Enter the service name.';
    if (!editing && !/^[a-z0-9_]{2,40}$/.test(code.trim().toLowerCase())) {
      local.code = '2 to 40 lowercase letters, numbers or underscores, like solar_install.';
    }
    setErrors(local);
    if (Object.keys(local).length > 0) return;

    setBusy(true);
    const body = {
      name,
      description,
      isActive,
      ...(position.trim() !== '' ? { position: Number(position) } : {}),
    };
    const result = editing
      ? await patchJson<{ serviceType: ServiceTypeDetail }>(`/api/v1/settings/service-types/${serviceType!.id}`, body)
      : await postJson<{ serviceType: ServiceTypeDetail }>('/api/v1/settings/service-types', { ...body, code });
    setBusy(false);
    if (!result.ok) {
      setErrors(result.fields);
      if (Object.keys(result.fields).length === 0) setMessage(result.message);
      return;
    }
    if (editing) {
      setToast('Service type saved. Recorded in the audit log.');
      router.refresh();
    } else {
      router.push(`/settings/service-types/${result.data.serviceType.id}`);
    }
  };

  return (
    <form
      className="card"
      aria-label={editing ? 'Service type details' : 'New service type'}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="card-head">
        <h2 className="t-h3">{editing ? 'Details' : 'New service type'}</h2>
        <Link href="/settings/service-types" className="btn btn-ghost btn-sm">
          All service types
        </Link>
      </div>
      {message && (
        <div className="alert alert-danger m-5 mb-0" role="alert">
          {message}
        </div>
      )}
      <div className="fgrid p-5">
        <TextField name="name" label="Name (required)" value={name} onChange={setName} error={errors.name} maxLength={100} placeholder="Generator Installation" />
        {editing ? (
          <div className="field">
            <span>Short code</span>
            <span className="mono flex h-9 items-center">{code}</span>
            <span className="hint">Used in exports. It can’t change after the service type is created.</span>
          </div>
        ) : (
          <TextField
            name="code"
            label="Short code (required)"
            value={code}
            onChange={(v) => setCode(v.toLowerCase())}
            error={errors.code}
            maxLength={40}
            placeholder="generator_install"
            hint="Used in exports, never shown to a customer. It can’t change later."
          />
        )}
        <Field name="description" label="Description" error={errors.description} className="wide">
          {(a11y) => (
            <textarea className="textarea" rows={2} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} {...a11y} />
          )}
        </Field>
        <TextField
          name="position"
          label="Position in the list"
          inputMode="numeric"
          value={position}
          onChange={(v) => setPosition(v.replace(/\D/g, ''))}
          error={errors.position}
          hint={editing ? undefined : 'Leave blank to add it at the end.'}
        />
        <div className="field justify-end">
          <label className="check-row">
            <input type="checkbox" className="check" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            <span>
              Offered on new tickets
              <span className="hint block">Turning this off retires the service without touching its history.</span>
            </span>
          </label>
        </div>
      </div>
      <div className="dialog-foot">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : editing ? 'Save details' : 'Create and add questions'}
        </button>
      </div>
      {toast && <Toast message={toast} onClose={closeToast} />}
    </form>
  );
}
