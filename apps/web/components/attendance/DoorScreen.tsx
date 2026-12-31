'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { DoorCode } from '@a1/core/services';
import { hhmm12 } from '@/lib/attendance-labels';
import { initials, TIME_ZONE } from '@/lib/format';
import { CardReader } from './CardReader';

type State = { kind: 'starting' } | { kind: 'showing'; code: DoorCode } | { kind: 'offline' } | { kind: 'not_paired'; message: string };

/** The countdown ring around the code (canvas: r 47 in a 100 × 100 box). */
const CIRCUMFERENCE = 2 * Math.PI * 47;
const partsFmt = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', second: '2-digit', hour12: true, timeZone: TIME_ZONE });
const dateFmt = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TIME_ZONE });
const time12Fmt = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: TIME_ZONE });

/** The big clock: "8:27", ":06", "AM". */
function clockParts(ms: number) {
  const parts = partsFmt.formatToParts(ms);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return { hm: `${get('hour')}:${get('minute')}`, ss: get('second'), ampm: get('dayPeriod').toUpperCase() };
}

export function DoorScreen({ pairToken }: { pairToken: string | null }) {
  const [state, setState] = useState<State>({ kind: 'starting' });
  // The server's time, ticking each second; the clock and countdown follow it so they match the code.
  const [serverNow, setServerNow] = useState(() => Date.now());
  // The difference between the server's clock and the tablet's.
  const offset = useRef(0);
  // The last code shown, kept on screen (dimmed) while the connection is down.
  const [last, setLast] = useState<DoorCode | null>(null);
  const [offlineSince, setOfflineSince] = useState<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Fetch now (after a staff card scan, so "Last check-ins here" updates at once).
  const loadNow = useRef<(() => Promise<void>) | null>(null);
  const refresh = useCallback(() => void loadNow.current?.(), []);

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
        setLast(code);
        setOfflineSince(null);
        // Fetch the next code just after this one changes.
        schedule(Date.parse(code.expiresAt) - (Date.now() + offset.current) + 300);
      } catch {
        if (stopped) return;
        setState({ kind: 'offline' });
        setOfflineSince((since) => since ?? Date.now() + offset.current);
        schedule(5000);
      }
    };
    loadNow.current = load;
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
      loadNow.current = null;
      clearInterval(tick);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [pairToken]);

  if (state.kind === 'not_paired' || state.kind === 'starting' || (state.kind === 'offline' && !last)) {
    return (
      <main className="door-msg" role={state.kind === 'offline' ? 'alert' : undefined}>
        <h1 className="t-h2">{state.kind === 'starting' ? 'Starting…' : state.kind === 'offline' ? 'Codes paused: no connection' : 'This screen is not set up'}</h1>
        {state.kind === 'not_paired' && <p className="max-w-[520px] text-navy-200">{state.message}</p>}
        {state.kind === 'offline' && <p className="max-w-[520px] text-navy-200">Use the printed code by the door for now. This screen tries again every few seconds.</p>}
      </main>
    );
  }

  const offline = state.kind === 'offline';
  const c = state.kind === 'showing' ? state.code : last!;
  const left = offline ? 0 : Math.max(0, Date.parse(c.expiresAt) - serverNow);
  const fraction = Math.min(1, left / (c.rotationSeconds * 1000));
  const clockNow = clockParts(serverNow);

  return (
    <main className="door">
      <header className="door-head">
        {/* eslint-disable-next-line @next/next/no-img-element -- the small static logo; no image optimisation needed */}
        <img src="/a1-logo-white.png" alt="" width={40} height={40} className="door-logo" />
        <span className="flex min-w-0 flex-col">
          <span className="door-title">A-1 Technical Engineering Solutions · {c.screen.place}</span>
          <span className="door-sub">Check-in screen · A1 360</span>
        </span>
        <span className={`badge ${offline ? 'b-warning' : 'b-success'}`}>{offline ? 'Offline' : 'Online'}</span>
      </header>

      <div className={`door-body${c.mode === 'both' ? ' is-both' : ''}`}>
        {c.mode !== 'staff_cards' && (
          <section className="door-qrcard" aria-labelledby="scan-t">
            <div className="flex flex-col gap-1.5 text-center">
              <h1 id="scan-t" className="door-h1">
                Scan to check in or out
              </h1>
              <p className="m-0 text-base text-ink-2">
                Open A1 360 on your phone, tap <strong>Check in</strong>, then point the camera here.
              </p>
            </div>
            <div className={`door-qrwrap${offline ? ' is-paused' : ''}`}>
              <svg className="ring" viewBox="0 0 100 100" aria-hidden="true">
                <circle className="track" cx="50" cy="50" r="47" />
                <circle className="left" cx="50" cy="50" r="47" strokeDasharray={CIRCUMFERENCE} strokeDashoffset={CIRCUMFERENCE * (1 - fraction)} />
              </svg>
              {/* The QR is drawn on our own server from our own check-in link. */}
              <div className="door-qr" role="img" aria-label={`Check-in code, changes every ${c.rotationSeconds} seconds`} dangerouslySetInnerHTML={{ __html: c.svg }} />
            </div>
            {offline ? (
              <div className="door-offline" role="alert">
                <strong>No connection{offlineSince ? ` since ${time12Fmt.format(offlineSince)}` : ''}.</strong> This code can’t change, so it will stop working. Use the printed code by the door for now. The screen tries again every few seconds.
              </div>
            ) : (
              <span className="door-tick">
                New code in <strong>{Math.ceil(left / 1000)}</strong> s
              </span>
            )}
            <p className="t-sm muted m-0 text-center">
              A photo of this screen stops working within {c.rotationSeconds} seconds. Each phone can check in only for the person signed in on it.
            </p>
          </section>
        )}
        {c.mode !== 'door_code' && <CardReader camera={c.camera} onScanned={refresh} />}

        <aside className="door-side">
          <div className="door-clock">
            <span className="door-sub" suppressHydrationWarning>
              {dateFmt.format(serverNow)}
            </span>
            <span className="t" suppressHydrationWarning>
              {clockNow.hm}
              <span className="ss">:{clockNow.ss}</span> <span className="ap">{clockNow.ampm}</span>
            </span>
            {c.rule.judged && c.rule.start && c.rule.lateFrom && (
              <span className="door-sub">
                Work starts {hhmm12(c.rule.start)} · late after {hhmm12(c.rule.lateFrom)}
                {c.rule.draft ? ' (draft rule)' : ''}
              </span>
            )}
          </div>
          <section className="card door-recent" aria-labelledby="rec-t">
            <div className="card-head">
              <h2 id="rec-t" className="t-h3">
                Last check-ins here
              </h2>
              <span className="t-sm muted">{c.todayCount} today at this screen</span>
            </div>
            {c.recent.length === 0 ? (
              <p className="t-sm muted px-5 py-4">Nobody yet today.</p>
            ) : (
              <ul>
                {c.recent.map((r) => (
                  <li key={`${r.at}-${r.name}`}>
                    <span className="avatar" aria-hidden="true">
                      {initials(r.name)}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <strong className="truncate text-[15px]">{r.name}</strong>
                      {r.department && <span className="t-xs muted">{r.department}</span>}
                    </span>
                    <span className="text-[15px] font-semibold">{time12Fmt.format(new Date(r.at))}</span>
                    {r.kind === 'out' ? (
                      <span className="badge b-brand">Checked out</span>
                    ) : (
                      <span className={`badge ${r.late ? 'b-warning' : 'b-success'}`}>{r.late ? 'Late' : 'On time'}</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </main>
  );
}
