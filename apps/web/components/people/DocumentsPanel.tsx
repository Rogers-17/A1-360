'use client';

import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import type { DocumentAccess, DocumentView } from '@a1/core/services';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field, TextField } from '@/components/ui/Field';
import { Toast } from '@/components/ui/Toast';
import { deleteJson, postFile } from '@/lib/client-api';
import { formatDateTime } from '@/lib/format';
import { DOCUMENT_LABELS, formatBytes } from '@/lib/people-labels';

const MAX_BYTES = 10 * 1024 * 1024;
const ACCEPT = 'application/pdf,image/jpeg,image/png';

type Props = { employeeId: number; documents: DocumentView[]; access: DocumentAccess; note: string };

/** Documents on a staff record. Files download through the API; nothing is public. */
export function DocumentsPanel({ employeeId, documents, access, note }: Props) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [type, setType] = useState(access.uploadable[0] ?? 'cv');
  const [title, setTitle] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [removing, setRemoving] = useState<DocumentView | null>(null);
  const [removeError, setRemoveError] = useState('');

  const upload = async () => {
    setError('');
    if (!file) return setError('Choose a file first.');
    if (file.size > MAX_BYTES) return setError('That file is over 10 MB. Try a smaller one.');
    if (title.trim().length === 0) return setError('Give the document a title.');
    setBusy(true);
    const query = new URLSearchParams({ type, title: title.trim() });
    const result = await postFile(`/api/v1/employees/${employeeId}/documents?${query}`, file);
    setBusy(false);
    if (!result.ok) return setError(result.fields.title ?? result.fields.type ?? result.message);
    setTitle('');
    setFile(null);
    if (fileRef.current) fileRef.current.value = '';
    setToast('The document was added.');
    router.refresh();
  };

  const remove = async () => {
    if (!removing) return;
    setBusy(true);
    const result = await deleteJson(`/api/v1/employees/${employeeId}/documents/${removing.id}`);
    setBusy(false);
    if (!result.ok) return setRemoveError(result.message);
    setRemoving(null);
    setToast('The document was removed.');
    router.refresh();
  };

  return (
    <section className="card" aria-labelledby="docs-title">
      <div className="toolbar">
        <h2 id="docs-title" className="sr">
          Documents
        </h2>
        <span className="t-sm muted">{note}</span>
      </div>
      {documents.length === 0 ? (
        <EmptyState title="No documents yet." />
      ) : (
        <div className="tscroll">
          <table className="dt" style={{ minWidth: 600 }}>
            <thead>
              <tr>
                <th scope="col">Document</th>
                <th scope="col">Type</th>
                <th scope="col">Added</th>
                {access.manage && (
                  <th scope="col" style={{ width: 96 }}>
                    <span className="sr">Actions</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {documents.map((d) => (
                <tr key={d.id}>
                  <td className="strong">
                    <a href={`/api/v1/employees/${employeeId}/documents/${d.id}/file`}>{d.title}</a>
                    <span className="t-xs muted block font-normal">{formatBytes(d.sizeBytes)}</span>
                  </td>
                  <td>{d.typeLabel}</td>
                  <td>
                    {formatDateTime(d.createdAt)}
                    {d.uploadedBy && <span className="t-xs muted block">by {d.uploadedBy}</span>}
                  </td>
                  {access.manage && (
                    <td className="text-right">
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => setRemoving(d)}>
                        Remove
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {access.uploadable.length > 0 && (
        <form
          className="fgrid border-t border-line p-5"
          aria-label="Add a document"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void upload();
          }}
        >
          <Field name="docType" label="Type">
            {(a11y) => (
              <select className="select" value={type} onChange={(e) => setType(e.target.value as typeof type)} {...a11y}>
                {access.uploadable.map((t) => (
                  <option key={t} value={t}>
                    {DOCUMENT_LABELS[t]}
                  </option>
                ))}
              </select>
            )}
          </Field>
          <TextField name="docTitle" label="Title" value={title} onChange={setTitle} maxLength={120} placeholder="CV, March 2026" />
          <Field name="docFile" label="File" hint="PDF, JPEG or PNG, up to 10 MB." error={error || undefined} className="wide">
            {(a11y) => (
              <input
                ref={fileRef}
                type="file"
                className="input py-2"
                accept={ACCEPT}
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                {...a11y}
              />
            )}
          </Field>
          <div className="wide flex justify-end">
            <button type="submit" className="btn btn-primary" disabled={busy || !file}>
              {busy && !removing ? 'Uploading…' : 'Add document'}
            </button>
          </div>
        </form>
      )}
      <ConfirmDialog
        open={removing !== null}
        title={`Remove “${removing?.title ?? ''}”?`}
        body="The file is deleted. The audit log keeps a note that it was there and who removed it."
        confirmLabel="Remove"
        danger
        busy={busy}
        error={removeError}
        onConfirm={() => void remove()}
        onCancel={() => {
          setRemoving(null);
          setRemoveError('');
        }}
      />
      {toast && <Toast message={toast} onClose={() => setToast('')} />}
    </section>
  );
}
