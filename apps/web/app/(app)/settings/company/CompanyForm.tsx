'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useMemo, useState } from 'react';
import type { CompanyView } from '@a1/core/services';
import { Field, TextField } from '@/components/ui/Field';
import { SaveBar } from '@/components/ui/SaveBar';
import { Toast } from '@/components/ui/Toast';
import { patchJson, type FieldErrors } from '@/lib/client-api';
import { formatDateTime } from '@/lib/format';

const KEYS = ['legalName', 'shortName', 'address', 'phone', 'email', 'taxNumber', 'registrationNumber'] as const;
type Key = (typeof KEYS)[number];
type Values = Record<Key, string>;

const toValues = (c: CompanyView): Values =>
  Object.fromEntries(KEYS.map((k) => [k, c[k] ?? ''])) as Values;

/** Company details (canvas Settings → Company). */
export function CompanyForm({ company }: { company: CompanyView }) {
  const router = useRouter();
  const [saved, setSaved] = useState<Values>(() => toValues(company));
  const [values, setValues] = useState<Values>(saved);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const closeToast = useCallback(() => setToast(''), []);

  const changed = useMemo(() => KEYS.filter((k) => values[k].trim() !== saved[k].trim()), [values, saved]);
  const set = (key: Key) => (value: string) => setValues((v) => ({ ...v, [key]: value }));

  const save = async () => {
    setMessage('');
    if (!values.legalName.trim()) {
      setErrors({ legalName: 'Enter the company’s legal name.' });
      return;
    }
    setBusy(true);
    const result = await patchJson<{ company: CompanyView }>('/api/v1/settings/company', values);
    setBusy(false);
    if (!result.ok) {
      setErrors(result.fields);
      if (Object.keys(result.fields).length === 0) setMessage(result.message);
      return;
    }
    const next = toValues(result.data.company);
    setSaved(next);
    setValues(next);
    setErrors({});
    setToast(`${changed.length} ${changed.length === 1 ? 'change' : 'changes'} saved. Recorded in the audit log.`);
    router.refresh();
  };

  return (
    <>
      <form
        className="card"
        aria-label="Company"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        {message && (
          <div className="alert alert-danger m-5 mb-0" role="alert">
            {message}
          </div>
        )}
        <div className="sec">
          <div>
            <h2 className="t-h3 mb-1">Company</h2>
            <p className="text-sm text-ink-3">Shown on invoices, quotations and other documents.</p>
            {company.updatedBy && (
              <p className="mt-2 text-xs text-ink-3">
                Last changed by {company.updatedBy}, {formatDateTime(company.updatedAt)}
              </p>
            )}
          </div>
          <div className="fgrid">
            <TextField
              name="legalName"
              label="Legal name (required)"
              wrapClassName="wide"
              value={values.legalName}
              onChange={set('legalName')}
              error={errors.legalName}
              maxLength={120}
              autoComplete="organization"
            />
            <TextField name="shortName" label="Short name on screens" value={values.shortName} onChange={set('shortName')} error={errors.shortName} maxLength={60} />
            <TextField
              name="phone"
              label="Phone"
              value={values.phone}
              onChange={set('phone')}
              error={errors.phone}
              maxLength={40}
              placeholder="+231 [number]"
              inputMode="tel"
            />
            <Field name="address" label="Address" error={errors.address} className="wide">
              {(a11y) => (
                <textarea
                  className="textarea"
                  rows={2}
                  maxLength={500}
                  placeholder="[Street address], [Area], Monrovia, Liberia"
                  value={values.address}
                  onChange={(e) => set('address')(e.target.value)}
                  {...a11y}
                />
              )}
            </Field>
            <TextField
              name="email"
              label="Email"
              type="email"
              value={values.email}
              onChange={set('email')}
              error={errors.email}
              maxLength={191}
              placeholder="info@[domain]"
            />
            <TextField
              name="taxNumber"
              label="Tax ID (TIN)"
              value={values.taxNumber}
              onChange={set('taxNumber')}
              error={errors.taxNumber}
              maxLength={60}
              placeholder="[Tax ID number]"
              hint="Printed on invoices. Which tax lines must appear: check with a Liberian lawyer or accountant."
            />
            <TextField
              name="registrationNumber"
              label="Business registration no."
              value={values.registrationNumber}
              onChange={set('registrationNumber')}
              error={errors.registrationNumber}
              maxLength={60}
              placeholder="[Registration number]"
            />
          </div>
        </div>
        <div className="sec">
          <div>
            <h2 className="t-h3 mb-1">Logo</h2>
            <p className="text-sm text-ink-3">Used on documents and the sign-in page. Changing the logo needs the CEO’s written OK.</p>
          </div>
          <div className="flex items-center gap-4 rounded-md border-[1.5px] border-dashed border-line-strong bg-[#fafafd] p-4">
            <span className="grid size-16 flex-none place-items-center rounded-xl bg-navy-900 text-xl font-bold text-accent" aria-hidden="true">
              A1
            </span>
            <p className="text-sm text-ink-3">Logo upload comes with file storage (P2).</p>
          </div>
        </div>
        {/* Lets Enter in a field save, like the Save button. */}
        <button type="submit" className="sr-only" tabIndex={-1} aria-hidden="true">
          Save
        </button>
      </form>

      {changed.length > 0 && (
        <SaveBar
          count={changed.length}
          busy={busy}
          onDiscard={() => {
            setValues(saved);
            setErrors({});
            setMessage('');
          }}
          onSave={() => void save()}
        />
      )}
      {toast && <Toast message={toast} onClose={closeToast} />}
    </>
  );
}
