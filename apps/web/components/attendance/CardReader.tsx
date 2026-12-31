'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CardPerson } from '@a1/core/services';
import { Avatar } from '@/components/ui/Avatar';
import { TIME_ZONE } from '@/lib/format';
import { QrScanner, type CameraProblem } from './QrScanner';

/** What the door tablet shows after a card is read, for five seconds. */
type Shown =
  | { result: 'in' | 'out'; at: string; late: boolean; judged: boolean; person: CardPerson; photo: string | null }
  | { result: 'repeat'; at: string; kind: 'in' | 'out'; person: CardPerson; photo: string | null }
  | { result: 'refused'; message: string; person: CardPerson | null; photo: string | null }
  | { result: 'error'; message: string };

const SHOW_MS = 5000;
const time12 = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TIME_ZONE });

const CAMERA_TEXT: Record<CameraProblem, string> = {
  insecure: 'The camera only opens on a secure (https) page.',
  unsupported: 'This browser can’t open the camera.',
  denied: 'Camera access is blocked for this page. Allow it in the browser’s site settings.',
  no_camera: 'No camera was found on this tablet.',
  failed: 'The camera could not be opened.',
};

/** Short tones made in the browser: two rising notes for a recorded scan, one low note for a refusal. */
function useBeep() {
  const ctx = useRef<AudioContext | null>(null);
  const [muted, setMuted] = useState(false);
  useEffect(() => {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx.current = new AC();
    // Browsers keep sound off until someone touches the page once.
    const check = () => setMuted(ctx.current?.state === 'suspended');
    const wake = () => void ctx.current?.resume().then(check);
    check();
    window.addEventListener('pointerdown', wake);
    window.addEventListener('keydown', wake);
    return () => {
      window.removeEventListener('pointerdown', wake);
      window.removeEventListener('keydown', wake);
      void ctx.current?.close();
    };
  }, []);
  const play = useCallback((ok: boolean) => {
    const c = ctx.current;
    if (!c || c.state !== 'running') return;
    const notes = ok ? [880, 1320] : [220];
    notes.forEach((hz, i) => {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.frequency.value = hz;
      osc.type = ok ? 'sine' : 'square';
      const start = c.currentTime + i * 0.14;
      gain.gain.setValueAtTime(0.2, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + (ok ? 0.13 : 0.35));
      osc.connect(gain).connect(c.destination);
      osc.start(start);
      osc.stop(start + (ok ? 0.14 : 0.36));
    });
  }, []);
  return { play, muted };
}

/**
 * The staff card reader on a door tablet (P3d Stage 5, SmartSchool's flow):
 * the tablet's camera reads the QR code on a staff ID card, and a USB
 * scanner gun, which types the code and Enter, works too. Each card is
 * recorded at once; the person's photo shows so whoever watches the door can
 * see it is them.
 */
export function CardReader({ camera, onScanned }: { camera: 'front' | 'back'; onScanned: () => void }) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [problem, setProblem] = useState<CameraProblem | null>(null);
  const [cameraKey, setCameraKey] = useState(0);
  const busy = useRef(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { play, muted } = useBeep();

  const submit = useCallback(
    async (code: string) => {
      if (busy.current) return;
      busy.current = true;
      let next: Shown;
      try {
        const res = await fetch('/api/v1/door/card-scan', {
          method: 'POST',
          credentials: 'same-origin',
          cache: 'no-store',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ code }),
        });
        const body = (await res.json().catch(() => ({}))) as { scan?: Shown; error?: { message?: string } };
        next = res.ok && body.scan ? body.scan : { result: 'error', message: body.error?.message ?? 'The scan was not recorded. Try again.' };
      } catch {
        next = { result: 'error', message: 'No connection, so the scan was not recorded. Try again in a moment, or check in with your phone.' };
      }
      busy.current = false;
      play(next.result === 'in' || next.result === 'out' || next.result === 'repeat');
      setShown(next);
      onScanned();
      if (hideTimer.current) clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(() => {
        setShown(null);
        setCameraKey((k) => k + 1);
      }, SHOW_MS);
    },
    [onScanned, play],
  );

  // A USB scanner types the whole code in a burst and presses Enter; a person typing is far slower.
  useEffect(() => {
    let buffer = '';
    let lastKey = 0;
    const onKey = (e: KeyboardEvent) => {
      const now = Date.now();
      if (now - lastKey > 100) buffer = '';
      lastKey = now;
      if (e.key === 'Enter') {
        if (buffer.length >= 6) void submit(buffer);
        buffer = '';
      } else if (e.key.length === 1) {
        buffer += e.key;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [submit]);

  useEffect(
    () => () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    },
    [],
  );

  return (
    <section className="door-qrcard door-cards" aria-labelledby="cards-t" aria-live="polite">
      {shown ? (
        <CardResult shown={shown} />
      ) : (
        <>
          <div className="flex flex-col gap-1.5 text-center">
            <h1 id="cards-t" className="door-h1">
              Scan your staff card
            </h1>
            <p className="m-0 text-base text-ink-2">Hold the QR code on your A1 360 staff ID card up to the camera.</p>
          </div>
          {problem ? (
            <div className="door-offline" role="alert">
              <strong>The camera can’t be used.</strong> {CAMERA_TEXT[problem]} A USB card scanner still works.
              <button
                type="button"
                className="btn btn-outline btn-sm mt-2"
                onClick={() => {
                  setProblem(null);
                  setCameraKey((k) => k + 1);
                }}
              >
                Try the camera again
              </button>
            </div>
          ) : (
            <QrScanner
              key={cameraKey}
              facing={camera === 'front' ? 'user' : 'environment'}
              hint="Hold the card’s QR code inside the frame"
              onResult={(text) => void submit(text)}
              onProblem={setProblem}
            />
          )}
          <p className="t-sm muted m-0 text-center">Your photo shows when the card is read, so the door can see it is you.{muted ? ' Tap the screen once to turn on the scan sound.' : ''}</p>
        </>
      )}
    </section>
  );
}

function CardResult({ shown }: { shown: Shown }) {
  if (shown.result === 'error' || (shown.result === 'refused' && !shown.person)) {
    return (
      <div className="card-result" role="alert">
        <span className="state-ico no" aria-hidden="true">
          <svg className="ico" viewBox="0 0 24 24">
            <path d="M12 8v5M12 16.5h.01" />
            <circle cx="12" cy="12" r="9" />
          </svg>
        </span>
        <strong className="cr-status is-bad">{shown.result === 'error' ? 'Not recorded' : 'That card didn’t work'}</strong>
        <p className="m-0 max-w-[460px] text-base text-ink-2">{shown.message}</p>
      </div>
    );
  }
  const p = shown.person!;
  const at = shown.result === 'refused' ? null : time12.format(new Date(shown.at));
  const [status, tone] =
    shown.result === 'in'
      ? [`Signed in ${at}${shown.judged ? (shown.late ? ' · Late' : ' · On time') : ''}`, shown.late ? 'is-late' : 'is-ok']
      : shown.result === 'out'
        ? [`Signed out ${at}`, 'is-out']
        : shown.result === 'repeat'
          ? [`Already recorded at ${at}`, 'is-out']
          : ['That card didn’t work', 'is-bad'];
  return (
    <div className="card-result" role={shown.result === 'refused' ? 'alert' : 'status'}>
      <Avatar userId={p.userId} name={p.name} src={shown.photo} gender={p.gender} className="cr-photo" />
      <strong className="cr-name">{p.name}</strong>
      <span className="t-body muted-2">{[p.staffId, p.jobTitle, p.department].filter(Boolean).join(' · ')}</span>
      <strong className={`cr-status ${tone}`}>{status}</strong>
      {shown.result === 'refused' && <p className="m-0 max-w-[460px] text-base text-ink-2">{shown.message}</p>}
    </div>
  );
}
