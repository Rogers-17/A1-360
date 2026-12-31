'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useState } from 'react';
import type { QuestionView, ServiceTypeDetail } from '@a1/core/services';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Toast } from '@/components/ui/Toast';
import { postJson } from '@/lib/client-api';
import { formatDateTime } from '@/lib/format';

export const ANSWER_TYPE_LABELS: Record<QuestionView['answerType'], string> = {
  TEXT: 'Short text',
  LONG_TEXT: 'Long text',
  NUMBER: 'Number',
  BOOLEAN: 'Yes / No',
  CHOICE: 'Choice',
};

/**
 * The question set: active questions in order (move up or down, retire),
 * then retired ones, greyed, with no actions.
 */
export function QuestionSet({ serviceType }: { serviceType: ServiceTypeDetail }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<number | null>(null);
  const [retiring, setRetiring] = useState<QuestionView | null>(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);
  const active = serviceType.questions.filter((q) => !q.retiredAt);

  const move = async (question: QuestionView, direction: 'up' | 'down') => {
    setBusyId(question.id);
    setError('');
    const result = await postJson(`/api/v1/settings/questions/${question.id}/move`, { direction });
    setBusyId(null);
    if (!result.ok) setError(result.message);
    else router.refresh();
  };

  const retire = async (reason: string) => {
    if (!retiring) return;
    setBusyId(retiring.id);
    setError('');
    const result = await postJson(`/api/v1/settings/questions/${retiring.id}/retire`, { reason });
    setBusyId(null);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setRetiring(null);
    setToast('Question retired. Answers already recorded are unchanged.');
    router.refresh();
  };

  if (serviceType.questions.length === 0) {
    return (
      <section className="card px-6 py-10 text-center" aria-label="Question set">
        <h3 className="t-h3">No questions in this set yet</h3>
        <p className="mt-1 text-sm text-ink-3">
          Until this set has questions, a technician sent to a job of this type has nothing structured to fill in. Add the
          questions below: they appear on the phone in this order.
        </p>
      </section>
    );
  }

  return (
    <section className="card" aria-labelledby="qs-title">
      <div className="card-head">
        <h3 id="qs-title" className="t-h3">
          Question set
        </h3>
        <span className="text-[13px] text-ink-3">Technician answers and client responses are kept as separate groups.</span>
      </div>
      {error && !retiring && (
        <div className="alert alert-danger m-4" role="alert">
          {error}
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="dt" style={{ minWidth: 820 }}>
          <thead>
            <tr>
              <th scope="col" style={{ width: 56 }}>
                Order
              </th>
              <th scope="col">Question</th>
              <th scope="col">Answer type</th>
              <th scope="col">Asked of</th>
              <th scope="col">Required</th>
              <th scope="col">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {serviceType.questions.map((q) => {
              const index = active.findIndex((a) => a.id === q.id);
              return (
                <tr key={q.id} className={q.retiredAt ? 'is-retired' : undefined}>
                  <td className="mono">{q.retiredAt ? '—' : index + 1}</td>
                  <td className="whitespace-normal py-3">
                    <span className="font-medium text-ink">{q.text}</span>
                    {q.retiredAt && (
                      <span className="badge ml-2">
                        Retired {formatDateTime(q.retiredAt)}
                        {q.retiredBy ? ` by ${q.retiredBy}` : ''}
                      </span>
                    )}
                    {q.helpText && <span className="block text-[13px] text-ink-3">{q.helpText}</span>}
                    {q.choices.length > 0 && <span className="block text-[13px] text-ink-3">Options: {q.choices.join(' · ')}</span>}
                  </td>
                  <td className="text-[13px]">{ANSWER_TYPE_LABELS[q.answerType]}</td>
                  <td>{q.respondent === 'CLIENT' ? <span className="badge b-brand no-dot">Client</span> : <span className="badge no-dot">Technician</span>}</td>
                  <td>{q.isRequired ? 'Yes' : <span className="text-ink-3">No</span>}</td>
                  <td className="text-right">
                    {/* Nothing about a retired question can be moved or retired again. */}
                    {!q.retiredAt && (
                      <span className="inline-flex gap-1">
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          aria-label={`Move “${q.text}” up`}
                          disabled={busyId !== null || index === 0}
                          onClick={() => void move(q, 'up')}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          aria-label={`Move “${q.text}” down`}
                          disabled={busyId !== null || index === active.length - 1}
                          onClick={() => void move(q, 'down')}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm text-danger"
                          disabled={busyId !== null}
                          onClick={() => {
                            setError('');
                            setRetiring(q);
                          }}
                        >
                          Retire
                        </button>
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-line px-5 py-3 text-[13px] text-ink-3">
        Retiring stops a question appearing on new assessments. Every answer already recorded keeps the text it was asked
        with, so a past assessment still reads correctly years later. To reword a question, retire it and add the new wording.
      </p>

      <ConfirmDialog
        open={retiring !== null}
        title="Retire this question?"
        body={retiring ? `“${retiring.text}” will stop appearing on new assessments. This can’t be undone, but answers already recorded stay as they are.` : ''}
        confirmLabel="Retire question"
        danger
        askReason
        busy={busyId !== null}
        error={retiring ? error : ''}
        onConfirm={(reason) => void retire(reason)}
        onCancel={() => {
          setRetiring(null);
          setError('');
        }}
      />
      {toast && <Toast message={toast} onClose={closeToast} />}
    </section>
  );
}
