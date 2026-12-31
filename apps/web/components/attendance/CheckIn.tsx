'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CheckInResult } from '@a1/core/services';
import { patchJson, postJson } from '@/lib/client-api';
import { clock } from '@/lib/attendance-labels';

type State =
  | { kind: 'ready' }
  | { kind: 'scanning' }
  | { kind: 'working' }
  | { kind: 'done'; result: CheckInResult }
  | { kind: 'refused'; code: string; message: string }
  | { kind: 'error'; message: string };

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorClass = new (options: { formats: string[] }) => Detector;

const detectorClass = () => (typeof window !== 'undefined' ? ((window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector ?? null) : null);
const subscribe = () => () => {};

/** The phone's id for one code, kept for the session so a reload or double tap records once. */
function requestIdFor(code: string): string {
  const key = `a1360.checkin.${code}`;
  try {
    const known = sessionStorage.getItem(key);
    if (known) return known;
    const id = crypto.randomUUID();
    sessionStorage.setItem(key, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

/** Reads the code out of a scanned link, or takes the text as it is. */
function codeFrom(scanned: string): string {
  try {
    return new URL(scanned).searchParams.get('c') ?? scanned;
  } catch {
    return scanned;
  }
}

export function CheckIn({ code, firstName }: { code: string | null; firstName: string }) {
  const [state, setState] = useState<State>(code ? { kind: 'working' } : { kind: 'ready' });
  const canScan = useSyncExternalStore(subscribe, () => detectorClass() !== null && !!navigator.mediaDevices, () => false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const started = useRef(false);

  const submit = async (value: string) => {
    const result = await postJson<{ checkIn: CheckInResult }>('/api/v1/attendance/check-in', { code: value, requestId: requestIdFor(value) });
    // The code has done its job: take it out of the address bar.
    window.history.replaceState(null, '', '/check-in');
    if (result.ok) setState({ kind: 'done', result: result.data.checkIn });
    else if (result.status === 409 || result.status === 429) setState({ kind: 'refused', code: result.code, message: result.message });
    else setState({ kind: 'error', message: result.message });
  };

  useEffect(() => {
    if (!code || started.current) return;
    started.current = true;
    void submit(code);
  }, [code]);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };
  useEffect(() => stopCamera, []);

  const scan = async () => {
    const Klass = detectorClass();
    if (!Klass) return;
    setState({ kind: 'scanning' });
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      streamRef.current = stream;
      const video = videoRef.current;
      if (!video) return stopCamera();
      video.srcObject = stream;
      await video.play();
      const detector = new Klass({ formats: ['qr_code'] });
      const tick = async () => {
        if (!streamRef.current) return;
        const found = await detector.detect(video).catch(() => []);
        if (found[0]?.rawValue) {
          stopCamera();
          setState({ kind: 'working' });
          await submit(codeFrom(found[0].rawValue));
          return;
        }
        setTimeout(() => void tick(), 250);
      };
      void tick();
    } catch {
      stopCamera();
      setState({ kind: 'error', message: 'The camera could not be opened. Allow camera access, or scan the code with your phone’s camera app.' });
    }
  };

  return (
    <div className="checkin">
      {state.kind === 'ready' && (
        <section className="card big" aria-labelledby="ci-title">
          <h1 id="ci-title" className="t-h2">
            Hello{firstName ? `, ${firstName}` : ''}
          </h1>
          <p className="text-sm text-ink-3">Scan the code on the door screen to check in or out.</p>
          {canScan ? (
            <button type="button" className="btn btn-primary btn-lg w-full" onClick={() => void scan()}>
              Scan the door code
            </button>
          ) : (
            <p className="text-sm text-ink">Open your phone’s camera and point it at the door code. The link it shows brings you back here.</p>
          )}
        </section>
      )}

      {/* The camera preview, mounted always so scan() can reach it; nothing is recorded or uploaded. */}
      <video ref={videoRef} className="w-full rounded-lg bg-navy-900" playsInline muted hidden={state.kind !== 'scanning'} />
      {state.kind === 'scanning' && (
        <section className="card big" aria-label="Scanning">
          <p className="text-sm text-ink-3">Point the camera at the code on the door screen.</p>
          <button
            type="button"
            className="btn btn-outline w-full"
            onClick={() => {
              stopCamera();
              setState({ kind: 'ready' });
            }}
          >
            Cancel
          </button>
        </section>
      )}

      {state.kind === 'working' && (
        <section className="card big" aria-live="polite">
          <p className="t-h3">Checking…</p>
        </section>
      )}

      {state.kind === 'done' && <Done result={state.result} />}

      {state.kind === 'refused' && <Refused code={state.code} message={state.message} canScan={canScan} onScan={() => void scan()} />}

      {state.kind === 'error' && (
        <section className="card big" role="alert">
          <p className="t-h3">That didn’t go through</p>
          <p className="text-sm text-ink-3">{state.message}</p>
          {canScan && (
            <button type="button" className="btn btn-primary w-full" onClick={() => void scan()}>
              Scan again
            </button>
          )}
        </section>
      )}
      {state.kind === 'scanning' ? null : (
        <Link href="/attendance" className="btn btn-ghost">
          My attendance
        </Link>
      )}
    </div>
  );
}

function Done({ result }: { result: CheckInResult }) {
  const [reason, setReason] = useState('');
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const save = async () => {
    const r = await patchJson(`/api/v1/attendance/scans/${result.scanId}/late-reason`, { reason });
    if (r.ok) setSaved(true);
    else setError(r.message);
  };
  return (
    <section className="card big" aria-live="polite">
      <span className={`chip ${result.late ? 'warn' : 'ok'}`}>{result.kind === 'in' ? (result.late ? 'Checked in late' : 'Checked in') : 'Checked out'}</span>
      <span className="time">{clock(result.at)}</span>
      <span className="text-sm text-ink-3">
        {result.place} · {result.methodLabel}
      </span>
      {result.late && !saved && (
        <form
          className="flex w-full flex-col gap-2 text-left"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label htmlFor="late-reason" className="text-sm font-medium">
            Want to say why? (optional)
          </label>
          <textarea id="late-reason" className="textarea" rows={2} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
          {error && <span className="err">{error}</span>}
          <button type="submit" className="btn btn-outline" disabled={reason.trim().length === 0}>
            Add the reason
          </button>
        </form>
      )}
      {saved && <span className="text-sm text-ink-3">Thanks, your reason was added.</span>}
    </section>
  );
}

function Refused({ code, message, canScan, onScan }: { code: string; message: string; canScan: boolean; onScan: () => void }) {
  const [asked, setAsked] = useState<'no' | 'sent' | 'error'>('no');
  const ask = async () => {
    const r = await postJson<{ status: string }>('/api/v1/attendance/me/phone-request', {});
    setAsked(r.ok ? 'sent' : 'error');
  };
  const rescan = code === 'code_expired' || code === 'code_unknown' || code === 'too_many_attempts';
  return (
    <section className="card big" role="alert">
      <span className="chip bad">Not recorded</span>
      <p className="text-base text-ink">{message}</p>
      {code === 'device_tied' && asked === 'no' && (
        <button type="button" className="btn btn-primary w-full" onClick={() => void ask()}>
          Ask HR to move it to this phone
        </button>
      )}
      {asked === 'sent' && <p className="text-sm text-ink-3">Sent. HR will move it; then scan again.</p>}
      {asked === 'error' && <p className="err">The request could not be sent. Tell HR.</p>}
      {rescan && canScan && (
        <button type="button" className="btn btn-primary w-full" onClick={onScan}>
          Scan again
        </button>
      )}
      {rescan && !canScan && <p className="text-sm text-ink-3">Scan the door screen again with your phone’s camera.</p>}
    </section>
  );
}
