'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import { ANSWER_TYPES, RESPONDENTS } from '@a1/core/settings';
import { Field, TextField } from '@/components/ui/Field';
import { Toast } from '@/components/ui/Toast';
import { postJson, type FieldErrors } from '@/lib/client-api';
import { ANSWER_TYPE_LABELS } from './QuestionSet';

type AnswerType = (typeof ANSWER_TYPES)[number];
type Respondent = (typeof RESPONDENTS)[number];

const EMPTY = { text: '', helpText: '', answerType: 'TEXT' as AnswerType, respondent: 'TECHNICIAN' as Respondent, choices: '', isRequired: true };

/** "Add a question": it goes to the end of the set. Choice options are typed one per line. */
export function AddQuestionForm({ serviceTypeId }: { serviceTypeId: number }) {
  const router = useRouter();
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState('');
  const [toast, setToast] = useState('');
  const [busy, setBusy] = useState(false);
  const closeToast = useCallback(() => setToast(''), []);
  const set = <K extends keyof typeof EMPTY>(key: K, value: (typeof EMPTY)[K]) => setForm((f) => ({ ...f, [key]: value }));

  const choices = form.choices
    .split('\n')
    .map((c) => c.trim())
    .filter(Boolean);

  const submit = async () => {
    setMessage('');
    const local: FieldErrors = {};
    if (!form.text.trim()) local.text = 'Enter the question.';
    if (form.answerType === 'CHOICE' && choices.length === 0) local.choices = 'A choice question needs at least one option.';
    setErrors(local);
    if (Object.keys(local).length > 0) return;

    setBusy(true);
    const result = await postJson(`/api/v1/settings/service-types/${serviceTypeId}/questions`, {
      text: form.text,
      helpText: form.helpText,
      answerType: form.answerType,
      respondent: form.respondent,
      choices: form.answerType === 'CHOICE' ? choices : [],
      isRequired: form.isRequired,
    });
    setBusy(false);
    if (!result.ok) {
      // Zod reports an option problem as choices.0, choices.1 …
      const fields = { ...result.fields };
      for (const key of Object.keys(fields)) if (key.startsWith('choices.')) fields.choices ??= fields[key]!;
      setErrors(fields);
      if (Object.keys(fields).length === 0) setMessage(result.message);
      return;
    }
    setForm(EMPTY);
    setErrors({});
    setToast('Question added at the end of the set.');
    router.refresh();
  };

  return (
    <form
      className="card max-w-[720px]"
      aria-labelledby="aq-title"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="card-head">
        <h3 id="aq-title" className="t-h3">
          Add a question
        </h3>
      </div>
      {message && (
        <div className="alert alert-danger m-5 mb-0" role="alert">
          {message}
        </div>
      )}
      <div className="fgrid p-5">
        <TextField name="text" label="The question (required)" wrapClassName="wide" value={form.text} onChange={(v) => set('text', v)} error={errors.text} maxLength={300} />
        <TextField
          name="helpText"
          label="Guidance for the technician"
          wrapClassName="wide"
          value={form.helpText}
          onChange={(v) => set('helpText', v)}
          error={errors.helpText}
          maxLength={300}
        />
        <Field name="answerType" label="Answer type" error={errors.answerType}>
          {(a11y) => (
            <select className="select" value={form.answerType} onChange={(e) => set('answerType', e.target.value as AnswerType)} {...a11y}>
              {ANSWER_TYPES.map((t) => (
                <option key={t} value={t}>
                  {ANSWER_TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field name="respondent" label="Who answers it" error={errors.respondent}>
          {(a11y) => (
            <select className="select" value={form.respondent} onChange={(e) => set('respondent', e.target.value as Respondent)} {...a11y}>
              <option value="TECHNICIAN">Technician</option>
              <option value="CLIENT">Client</option>
            </select>
          )}
        </Field>
        {form.answerType === 'CHOICE' && (
          <Field name="choices" label="Options (one per line)" error={errors.choices} hint="Up to 20 options." className="wide">
            {(a11y) => (
              <textarea
                className="textarea"
                rows={4}
                placeholder={'Corrugated iron\nConcrete tile\nFlat concrete'}
                value={form.choices}
                onChange={(e) => set('choices', e.target.value)}
                {...a11y}
              />
            )}
          </Field>
        )}
        <label className="check-row wide">
          <input type="checkbox" className="check" checked={form.isRequired} onChange={(e) => set('isRequired', e.target.checked)} />
          Must be answered before submitting
        </label>
      </div>
      <div className="dialog-foot">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Adding…' : 'Add question'}
        </button>
      </div>
      {toast && <Toast message={toast} onClose={closeToast} />}
    </form>
  );
}
