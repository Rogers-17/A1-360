'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { OwnProfile } from '@a1/core/services';
import { Field, TextField } from '@/components/ui/Field';
import { Toast } from '@/components/ui/Toast';
import { patchJson, type FieldErrors } from '@/lib/client-api';

type Details = OwnProfile['details'];
type Values = { [K in keyof Details]: K extends 'showBirthday' ? boolean : string };

const toValues = (d: Details): Values => ({
  dateOfBirth: d.dateOfBirth ?? '',
  showBirthday: d.showBirthday,
  bio: d.bio,
  personalPhone: d.personalPhone ?? '',
  address: d.address,
  emergencyName: d.emergencyName ?? '',
  emergencyRelationship: d.emergencyRelationship ?? '',
  emergencyPhone: d.emergencyPhone ?? '',
  linkedinUrl: d.linkedinUrl ?? '',
  xUrl: d.xUrl ?? '',
  facebookUrl: d.facebookUrl ?? '',
  websiteUrl: d.websiteUrl ?? '',
});

/** Personal details only you edit. Each save is recorded by field name, never by value. */
export function ProfileForm({ details }: { details: Details }) {
  const router = useRouter();
  const initial = toValues(details);
  const [v, setV] = useState<Values>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);
  const text = (key: Exclude<keyof Values, 'showBirthday'>) => (value: string) => setV((cur) => ({ ...cur, [key]: value }));

  const save = async () => {
    setMessage('');
    setBusy(true);
    const result = await patchJson<{ changed: string[] }>('/api/v1/profile', v);
    setBusy(false);
    if (!result.ok) {
      setErrors(result.fields);
      if (Object.keys(result.fields).length === 0) setMessage(result.message);
      return;
    }
    setErrors({});
    setToast(result.data.changed.length === 0 ? 'Nothing had changed.' : 'Your details were saved.');
    router.refresh();
  };

  return (
    <form
      className="card"
      aria-label="Personal details"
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
          <h2 className="t-h3">About you</h2>
          <p className="hint mt-1">Your date of birth is private to you. “Show my birthday” lets colleagues see the day and month wherever A1 360 lists birthdays.</p>
        </div>
        <div className="fgrid">
          <TextField name="dateOfBirth" label="Date of birth" type="date" value={v.dateOfBirth} onChange={text('dateOfBirth')} error={errors.dateOfBirth} />
          <label className="check-row self-end pb-2">
            <input type="checkbox" className="check" checked={v.showBirthday} onChange={(e) => setV((cur) => ({ ...cur, showBirthday: e.target.checked }))} />
            <span>Show my birthday to colleagues</span>
          </label>
          <Field name="bio" label="A line about you" error={errors.bio} hint={`${v.bio.length}/280`} className="wide">
            {(a11y) => <textarea className="textarea" rows={2} maxLength={280} value={v.bio} onChange={(e) => text('bio')(e.target.value)} {...a11y} />}
          </Field>
          <TextField name="personalPhone" label="Personal phone" type="tel" inputMode="tel" value={v.personalPhone} onChange={text('personalPhone')} error={errors.personalPhone} maxLength={20} />
          <TextField name="address" label="Home area or address" value={v.address} onChange={text('address')} error={errors.address} maxLength={200} />
        </div>
      </div>
      <div className="sec">
        <div>
          <h2 className="t-h3">Emergency contact</h2>
          <p className="hint mt-1">Who A-1 calls if something happens to you at work. HR can see it.</p>
        </div>
        <div className="fgrid">
          <TextField name="emergencyName" label="Name" value={v.emergencyName} onChange={text('emergencyName')} error={errors.emergencyName} maxLength={120} />
          <TextField name="emergencyRelationship" label="Relationship" value={v.emergencyRelationship} onChange={text('emergencyRelationship')} error={errors.emergencyRelationship} maxLength={60} placeholder="Sister" />
          <TextField name="emergencyPhone" label="Phone" type="tel" inputMode="tel" value={v.emergencyPhone} onChange={text('emergencyPhone')} error={errors.emergencyPhone} maxLength={20} />
        </div>
      </div>
      <div className="sec">
        <div>
          <h2 className="t-h3">Links</h2>
          <p className="hint mt-1">Optional. Links must be https.</p>
        </div>
        <div className="fgrid">
          <TextField name="linkedinUrl" label="LinkedIn" type="url" inputMode="url" value={v.linkedinUrl} onChange={text('linkedinUrl')} error={errors.linkedinUrl} maxLength={200} placeholder="https://www.linkedin.com/in/…" />
          <TextField name="xUrl" label="X" type="url" inputMode="url" value={v.xUrl} onChange={text('xUrl')} error={errors.xUrl} maxLength={200} placeholder="https://x.com/…" />
          <TextField name="facebookUrl" label="Facebook" type="url" inputMode="url" value={v.facebookUrl} onChange={text('facebookUrl')} error={errors.facebookUrl} maxLength={200} placeholder="https://www.facebook.com/…" />
          <TextField name="websiteUrl" label="Website" type="url" inputMode="url" value={v.websiteUrl} onChange={text('websiteUrl')} error={errors.websiteUrl} maxLength={200} placeholder="https://…" />
        </div>
      </div>
      <div className="dialog-foot">
        <button type="submit" className="btn btn-primary" disabled={busy || !dirty}>
          {busy ? 'Saving…' : 'Save details'}
        </button>
      </div>
      {toast && <Toast message={toast} onClose={() => setToast('')} />}
    </form>
  );
}
