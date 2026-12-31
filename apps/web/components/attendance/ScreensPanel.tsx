'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ScreenView } from '@a1/core/services';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Field, TextField } from '@/components/ui/Field';
import { Toast } from '@/components/ui/Toast';
import { patchJson, postJson } from '@/lib/client-api';
import { clock12 } from '@/lib/attendance-labels';
import { formatDateTime } from '@/lib/format';

const ROTATIONS = [15, 20, 30, 60];

type Mode = ScreenView['mode'];
type Camera = ScreenView['camera'];
const MODES: { value: Mode; label: string }[] = [
  { value: 'door_code', label: 'Door code' },
  { value: 'staff_cards', label: 'Staff cards' },
  { value: 'both', label: 'Both' },
];
const MODE_LABEL: Record<Mode, string> = { door_code: 'Door code', staff_cards: 'Staff cards', both: 'Door code and staff cards' };

type Draft = { name: string; place: string; rotationSeconds: number; mode: Mode; camera: Camera; isActive: boolean };
const EMPTY: Draft = { name: '', place: '', rotationSeconds: 20, mode: 'door_code', camera: 'front', isActive: true };

/** Door screens (tablets by the door): add, change, pair with a one-time link, unpair. */
export function ScreensPanel({ screens }: { screens: ScreenView[] }) {
  const router = useRouter();
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<{ screen: string; link: string; expiresAt: string } | null>(null);
  const [unpairing, setUnpairing] = useState<ScreenView | null>(null);
  const [actionError, setActionError] = useState('');
  const [toast, setToast] = useState('');

  const open = (s: ScreenView | null) => {
    setFields({});
    setEditing(s ? s.id : 'new');
    setDraft(s ? { name: s.name, place: s.place, rotationSeconds: s.rotationSeconds, mode: s.mode, camera: s.camera, isActive: s.isActive } : EMPTY);
  };

  const save = async () => {
    setBusy(true);
    const result =
      editing === 'new'
        ? await postJson('/api/v1/attendance/screens', { name: draft.name, place: draft.place, rotationSeconds: draft.rotationSeconds, mode: draft.mode, camera: draft.camera })
        : await patchJson(`/api/v1/attendance/screens/${editing}`, draft);
    setBusy(false);
    if (!result.ok) return setFields(Object.keys(result.fields).length ? result.fields : { name: result.message });
    setToast(editing === 'new' ? 'The screen was added. Make a pairing link to set up the tablet.' : 'The screen was changed.');
    setEditing(null);
    router.refresh();
  };

  const pairingLink = async (s: ScreenView) => {
    setActionError('');
    setBusy(true);
    const result = await postJson<{ link: string; expiresAt: string }>(`/api/v1/attendance/screens/${s.id}/pairing-link`, {});
    setBusy(false);
    if (!result.ok) return setActionError(result.message);
    setLink({ screen: s.name, ...result.data });
    router.refresh();
  };

  const unpair = async () => {
    if (!unpairing) return;
    setBusy(true);
    const result = await postJson(`/api/v1/attendance/screens/${unpairing.id}/unpair`, {});
    setBusy(false);
    if (!result.ok) return setActionError(result.message);
    setUnpairing(null);
    setToast('The tablet was unpaired. It shows “not set up” until it is paired again.');
    router.refresh();
  };

  const form = (
    <form
      className="toolbar"
      aria-label={editing === 'new' ? 'Add a door screen' : 'Change the door screen'}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <TextField name="screen-name" label="Name" value={draft.name} onChange={(name) => setDraft({ ...draft, name })} error={fields.name} maxLength={60} placeholder="e.g. Front door tablet" wrapClassName="grow" />
      <TextField name="screen-place" label="Where" value={draft.place} onChange={(place) => setDraft({ ...draft, place })} error={fields.place} maxLength={80} placeholder="e.g. Head office, Monrovia" wrapClassName="grow" />
      <Field name="screen-rotation" label="New code every" error={fields.rotationSeconds}>
        {(a11y) => (
          <select className="select" value={draft.rotationSeconds} onChange={(e) => setDraft({ ...draft, rotationSeconds: Number(e.target.value) })} {...a11y}>
            {ROTATIONS.map((r) => (
              <option key={r} value={r}>
                {r} seconds
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field name="screen-mode" label="Shows" error={fields.mode}>
        {(a11y) => (
          <select className="select" value={draft.mode} onChange={(e) => setDraft({ ...draft, mode: e.target.value as Mode })} {...a11y}>
            {MODES.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        )}
      </Field>
      {draft.mode !== 'door_code' && (
        <Field name="screen-camera" label="Card camera" error={fields.camera}>
          {(a11y) => (
            <select className="select" value={draft.camera} onChange={(e) => setDraft({ ...draft, camera: e.target.value as Camera })} {...a11y}>
              <option value="front">Front (faces the person)</option>
              <option value="back">Back</option>
            </select>
          )}
        </Field>
      )}
      {editing !== 'new' && (
        <label className="check-row self-center pb-2">
          <input type="checkbox" className="check" checked={draft.isActive} onChange={(e) => setDraft({ ...draft, isActive: e.target.checked })} />
          <span>Switched on</span>
        </label>
      )}
      <span className="flex gap-2">
        <button type="button" className="btn btn-ghost" onClick={() => setEditing(null)}>
          Cancel
        </button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {editing === 'new' ? 'Add screen' : 'Save'}
        </button>
      </span>
    </form>
  );

  return (
    <section className="card" aria-labelledby="scr-t">
      <div className="card-head">
        <h2 id="scr-t" className="t-h2">
          Door screens
        </h2>
        {editing === null && (
          <button type="button" className="btn btn-outline btn-sm" onClick={() => open(null)}>
            Add screen
          </button>
        )}
      </div>
      {editing === 'new' && form}
      {link && (
        <div className="border-b border-line bg-subtle px-5 py-4" role="status">
          <p className="text-sm font-semibold">Pairing link for {link.screen}</p>
          <p className="mt-1 text-[13px] text-ink-3">Open it on the tablet within 15 minutes (until {formatDateTime(link.expiresAt)}). It works once and is not shown again.</p>
          <p className="mono mt-2 break-all text-[13px]">{link.link}</p>
          <span className="mt-2 flex flex-wrap gap-2">
            <button type="button" className="btn btn-outline btn-sm" onClick={() => void navigator.clipboard?.writeText(link.link).then(() => setToast('The link was copied.'))}>
              Copy link
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setLink(null)}>
              Hide
            </button>
          </span>
        </div>
      )}
      {actionError && (
        <p className="err px-5 pt-3" role="alert">
          {actionError}
        </p>
      )}
      {screens.length === 0 && editing !== 'new' ? (
        <EmptyState title="No door screens yet.">Add one for each entrance with a tablet.</EmptyState>
      ) : (
        <div className="tscroll">
          <table className="dt" style={{ minWidth: 640 }}>
            <thead>
              <tr>
                <th scope="col">Screen</th>
                <th scope="col">Status</th>
                <th scope="col">Last scan</th>
                <th scope="col">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {screens.map((s) =>
                editing === s.id ? (
                  <tr key={s.id}>
                    <td colSpan={4} className="p-0!">
                      {form}
                    </td>
                  </tr>
                ) : (
                  <tr key={s.id}>
                    <th scope="row">
                      {s.name}
                      <div className="t-xs muted font-normal">
                        {s.place} · {MODE_LABEL[s.mode]}
                        {s.mode !== 'staff_cards' && <> · new code every {s.rotationSeconds} s</>}
                        {s.mode !== 'door_code' && <> · {s.camera} camera</>}
                      </div>
                    </th>
                    <td>
                      <ScreenStatus screen={s} />
                    </td>
                    <td>{s.lastScan ? `${clock12(s.lastScan.at)} · ${s.lastScan.name}` : '—'}</td>
                    <td className="text-right">
                      <span className="inline-flex flex-wrap justify-end gap-1">
                        <button type="button" className="btn btn-ghost btn-sm" onClick={() => open(s)} disabled={editing !== null}>
                          Change
                        </button>
                        {s.paired && (
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => (setActionError(''), setUnpairing(s))}>
                            Unpair
                          </button>
                        )}
                        {s.isActive && (
                          <button type="button" className="btn btn-outline btn-sm" onClick={() => pairingLink(s)} disabled={busy}>
                            {s.paired ? 'Pair a new tablet' : 'Pairing link'}
                          </button>
                        )}
                      </span>
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      )}
      <p className="t-xs muted m-0 px-5 pt-2.5 pb-3.5">The code changes every few seconds, so a photo of the screen soon stops working. A screen needs the internet to show a new code.</p>
      <ConfirmDialog
        open={unpairing !== null}
        title="Unpair this tablet?"
        body={unpairing ? `${unpairing.name} stops showing codes at once. Staff can’t check in there until it is paired again.` : ''}
        confirmLabel="Unpair"
        danger
        busy={busy}
        error={actionError}
        onConfirm={unpair}
        onCancel={() => setUnpairing(null)}
      />
      {toast && <Toast message={toast} onClose={() => setToast('')} />}
    </section>
  );
}

/** "Online", "Offline 2 h", "Not paired"… (canvas Door screens status badge). */
function ScreenStatus({ screen: s }: { screen: ScreenView }) {
  if (!s.isActive) return <span className="badge">Switched off</span>;
  if (!s.paired) return <span className="badge b-warning">{s.pairingPending ? 'Waiting for the tablet' : 'Not paired'}</span>;
  if (s.online) return <span className="badge b-success">Online</span>;
  const minutes = s.offlineMinutes;
  if (minutes === null) return <span className="badge b-warning">Offline</span>;
  const since = minutes < 60 ? `${minutes} min` : minutes < 48 * 60 ? `${Math.round(minutes / 60)} h` : `${Math.round(minutes / 1440)} days`;
  return <span className="badge b-warning">Offline {since}</span>;
}
