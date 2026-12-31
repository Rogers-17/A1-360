'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { EmployeePayView } from '@a1/core/services';
import { Field, TextField } from '@/components/ui/Field';
import { Toast } from '@/components/ui/Toast';
import { putJson, type FieldErrors } from '@/lib/client-api';
import { formatDateTime } from '@/lib/format';

const toValues = (p: EmployeePayView) => ({
  bankName: p.bankName,
  bankBranch: p.bankBranch,
  accountName: p.accountName,
  accountNumber: p.accountNumber,
  socialSecurityNo: p.socialSecurityNo,
  taxId: p.taxId,
  payGrade: p.salary?.payGrade ?? '',
  basicSalary: p.salary?.basicSalary ?? '',
  salaryCurrency: p.salary?.salaryCurrency ?? 'USD',
});

/** Bank, tax and pay: HR with scope "all" only. Salary inputs appear only once the CEO has switched them on. */
export function PayForm({ employeeId, name, pay }: { employeeId: number; name: string; pay: EmployeePayView }) {
  const router = useRouter();
  const initial = toValues(pay);
  const [v, setV] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const dirty = JSON.stringify(v) !== JSON.stringify(initial);
  const set = (key: keyof typeof v) => (value: string) => setV((cur) => ({ ...cur, [key]: value }));

  const save = async () => {
    setMessage('');
    setBusy(true);
    const body = pay.salaryEnabled ? v : { ...v, payGrade: '', basicSalary: '' };
    const result = await putJson<{ changed: string[] }>(`/api/v1/employees/${employeeId}/pay`, body);
    setBusy(false);
    if (!result.ok) {
      setErrors(result.fields);
      if (Object.keys(result.fields).length === 0) setMessage(result.message);
      return;
    }
    setErrors({});
    setToast(result.data.changed.length === 0 ? 'Nothing had changed.' : 'The pay details were saved.');
    router.refresh();
  };

  return (
    <form
      className="card"
      aria-label="Bank, tax and pay"
      noValidate
      autoComplete="off"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <div className="card-head">
        <h2 className="t-h3">Bank, tax and pay</h2>
        <span className="text-[13px] text-ink-3">
          Seen by HR only. {name} sees their own bank and tax numbers in My profile.
          {pay.updatedAt && ` Last changed ${formatDateTime(pay.updatedAt)}.`}
        </span>
      </div>
      {message && (
        <div className="alert alert-danger m-5 mb-0" role="alert">
          {message}
        </div>
      )}
      <div className="sec">
        <div>
          <h3 className="t-h3">Bank account</h3>
          <p className="hint mt-1">Where salary is paid.</p>
        </div>
        <div className="fgrid">
          <TextField name="bankName" label="Bank" value={v.bankName} onChange={set('bankName')} error={errors.bankName} maxLength={80} />
          <TextField name="bankBranch" label="Branch" value={v.bankBranch} onChange={set('bankBranch')} error={errors.bankBranch} maxLength={80} />
          <TextField name="accountName" label="Account name" value={v.accountName} onChange={set('accountName')} error={errors.accountName} maxLength={120} />
          <TextField name="accountNumber" label="Account number" value={v.accountNumber} onChange={set('accountNumber')} error={errors.accountNumber} maxLength={40} className="input mono" />
        </div>
      </div>
      <div className="sec">
        <div>
          <h3 className="t-h3">Tax and social security</h3>
        </div>
        <div className="fgrid">
          <TextField name="socialSecurityNo" label="NASSCORP number" value={v.socialSecurityNo} onChange={set('socialSecurityNo')} error={errors.socialSecurityNo} maxLength={40} />
          <TextField name="taxId" label="Tax ID (TIN)" value={v.taxId} onChange={set('taxId')} error={errors.taxId} maxLength={40} />
        </div>
      </div>
      <div className="sec">
        <div>
          <h3 className="t-h3">Salary</h3>
          <p className="hint mt-1">Never shown in lists, exports or the audit log.</p>
        </div>
        {pay.salaryEnabled ? (
          <div className="fgrid">
            <TextField name="payGrade" label="Pay grade" value={v.payGrade} onChange={set('payGrade')} error={errors.payGrade} maxLength={40} />
            <Field name="basicSalary" label="Basic salary (monthly)" error={errors.basicSalary}>
              {(a11y) => (
                <div className="flex gap-2">
                  <select className="select max-w-24" aria-label="Currency" value={v.salaryCurrency} onChange={(e) => set('salaryCurrency')(e.target.value)}>
                    <option value="USD">US$</option>
                    <option value="LRD">L$</option>
                  </select>
                  <input className="input" inputMode="decimal" value={v.basicSalary} onChange={(e) => set('basicSalary')(e.target.value)} {...a11y} />
                </div>
              )}
            </Field>
          </div>
        ) : (
          <p className="text-sm text-ink-3">
            Salaries are not recorded yet. Recording pay is the CEO’s decision; once it is approved in writing, it is switched on in Settings → Policy.
          </p>
        )}
      </div>
      <div className="dialog-foot">
        <button type="submit" className="btn btn-primary" disabled={busy || !dirty}>
          {busy ? 'Saving…' : 'Save pay details'}
        </button>
      </div>
      {toast && <Toast message={toast} onClose={() => setToast('')} />}
    </form>
  );
}
