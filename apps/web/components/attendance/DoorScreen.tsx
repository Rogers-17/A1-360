'use client';

import { useEffect, useRef, useState } from 'react';
import type { DoorCode } from '@a1/core/services';
import { TIME_ZONE } from '@/lib/format';

type State = { kind: 'starting' } | { kind: 'showing'; code: DoorCode } | { kind: 'offline' } | { kind: 'not_paired'; message: string };

const R = 30;
const CIRCUMFERENCE = 2 * Math.PI * R;
const timeFmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: TIME_ZONE });
const secondsFmt = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: TIME_ZONE });

export function DoorScreen({ pairToken }: { pairToken: string | null }) {
  const [state, setState] = useState<State>({ kind: 'starting' });
  // The server's time, ticking each second; the clock and countdown follow it so they match the code.
  const [serverNow, setServerNow] = useState(() => Date.now());
  // The difference between the server's clock and the tablet's.
  const offset = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let stopped = false;
    const schedule = (ms: number) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void load(), Math.max(1000, ms));
    };
    const load = async () => {
      try {
        const res = await fetch('/api/v1/door/code', { credentials: 'same-origin', cache: 'no-store', headers: { accept: 'application/json' } });
        if (stopped) return;
        if (res.status === 403) {
          const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
          setState({ kind: 'not_paired', message: body.error?.message ?? 'This screen is not set up.' });
          return schedule(60_000);
        }
        if (!res.ok) throw new Error(String(res.status));
        const code = (await res.json()) as DoorCode;
        offset.current = Date.parse(code.serverTime) - Date.now();
        setServerNow(Date.parse(code.serverTime));
        setState({ kind: 'showing', code });
        // Fetch the next code just after this one changes.
        schedule(Date.parse(code.expiresAt) - (Date.now() + offset.current) + 300);
      } catch {
        if (stopped) return;
        setState({ kind: 'offline' });
        schedule(5000);
      }
    };
    const start = async () => {
      if (pairToken) {
        const res = await fetch('/api/v1/door/pair', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json', accept: 'application/json' },
          body: JSON.stringify({ token: pairToken }),
        }).catch(() => null);
        window.history.replaceState(null, '', '/door');
        if (!res || !res.ok) {
          const body = res ? ((await res.json().catch(() => ({}))) as { error?: { message?: string } }) : {};
          if (!stopped) setState({ kind: 'not_paired', message: body.error?.message ?? 'The pairing link did not work. Make a new one in HR → Check-in codes.' });
          return;
        }
      }
      await load();
    };
    void start();
    const tick = setInterval(() => setServerNow(Date.now() + offset.current), 1000);
    return () => {
      stopped = true;
      clearInterval(tick);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [pairToken]);

  if (state.kind === 'not_paired' || state.kind === 'starting') {
    return (
      <main className="door-msg">
        <h1 className="t-h2">{state.kind === 'starting' ? 'Starting…' : 'This screen is not set up'}</h1>
        {state.kind === 'not_paired' && <p className="max-w-[520px] text-navy-200">{state.message}</p>}
      </main>
    );
  }

  if (state.kind === 'offline') {
    return (
      <main className="door-msg" role="alert">
        <h1 className="t-h2">Codes paused: no connection</h1>
        <p className="max-w-[520px] text-navy-200">Use the printed code by the door for now. This screen tries again every few seconds.</p>
        <p className="text-navy-200" suppressHydrationWarning>
          {secondsFmt.format(serverNow)}
        </p>
      </main>
    );
  }

  const c = state.code;
  const left = Math.max(0, Date.parse(c.expiresAt) - serverNow);
  const fraction = Math.min(1, left / (c.rotationSeconds * 1000));
  return (
    <main className="door">
      <div className="qr" aria-label="Check-in code. Scan it with your phone’s camera." role="img">
        {/* The QR is drawn on our own server from our own check-in link. */}
        <div className="w-full" dangerouslySetInnerHTML={{ __html: c.svg }} />
      </div>
      <div className="side">
        <div>
          <p className="text-navy-200">{c.screen.place}</p>
          <p className="clock">{timeFmt.format(serverNow)}</p>
          {c.rule.judged && (
            <p className="rule">
              Work starts {c.rule.start} · late after {c.rule.lateFrom}
              {c.rule.draft ? ' (draft)' : ''}
            </p>
          )}
        </div>
        <div className="flex items-center gap-4">
          <svg className="ring" viewBox="0 0 72 72" aria-hidden="true">
            <circle className="track" cx="36" cy="36" r={R} />
            <circle className="left" cx="36" cy="36" r={R} strokeDasharray={CIRCUMFERENCE} strokeDashoffset={CIRCUMFERENCE * (1 - fraction)} />
          </svg>
          <p className="text-lg">
            Scan with your phone’s camera to check in or out.
            <span className="block text-navy-200">The code changes in {Math.ceil(left / 1000)} s.</span>
          </p>
        </div>
        <div>
          <h2 className="t-h3 text-white">Last check-ins</h2>
          {c.recent.length === 0 ? (
            <p className="mt-2 text-navy-200">Nobody yet today.</p>
          ) : (
            <ul className="recent mt-2">
              {c.recent.map((r) => (
                <li key={`${r.at}-${r.firstName}`}>
                  <span>{r.firstName}</span>
                  <span className="text-navy-200">
                    {r.kind === 'out' ? 'out' : 'in'} {timeFmt.format(new Date(r.at))}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </main>
  );
}
