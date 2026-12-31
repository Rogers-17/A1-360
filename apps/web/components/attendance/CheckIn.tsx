'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { CheckInResult, MyAttendance, RuleNote } from '@a1/core/services';
import { Avatar } from '@/components/ui/Avatar';
import { Icon } from '@/components/ui/Icon';
import { Toast } from '@/components/ui/Toast';
import { patchJson, postJson } from '@/lib/client-api';
import { clock12, minutes12, ruleLine } from '@/lib/attendance-labels';
import { TIME_ZONE } from '@/lib/format';
import { CAMERA_MESSAGES, cameraBlocker, QrScanner, type CameraProblem } from './QrScanner';

export type CheckInPerson = {
  userId: string;
  name: string;
  staffId: string | null;
  department: string | null;
  photoUpdatedAt: string | null;
  gender: 'male' | 'female' | null;
};

type Today = Pick<MyAttendance['today'], 'checkedIn' | 'firstIn' | 'lastScanAt'>;

type State =
  | { kind: 'ready' }
  | { kind: 'scanning' }
  | { kind: 'working' }
  | { kind: 'done'; result: CheckInResult }
  | { kind: 'refused'; code: string; message: string }
  | { kind: 'camera'; problem: CameraProblem }
  | { kind: 'error'; message: string };

type ToastState = { title: string; message: string } | null;

/** Refusals where scanning again is the fix (canvas "That code didn't work"). */
const RESCAN = new Set(['code_unknown', 'code_expired', 'code_stopped', 'too_many_attempts']);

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

const noop = () => () => {};

/** The current half-minute, client-side only (0 on the server), so the header clock never mismatches on hydration. */
function useTick(): number {
  return useSyncExternalStore(
    (onChange) => {
      const timer = window.setInterval(onChange, 15_000);
      return () => window.clearInterval(timer);
    },
    () => Math.floor(Date.now() / 30_000),
    () => 0,
  );
}

const dayHeading = (now: Date) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: TIME_ZONE }).format(now);

/** "Work starts 8:00 AM. After 8:15 AM counts as late (draft rule)." (canvas MobileCheckIn), or why lateness isn't judged. */
function phoneRuleLine(rules: RuleNote): string {
  const l = rules.lateness;
  if (!l.judged) return ruleLine(rules);
  return `Work starts ${minutes12(l.startMinutes)}. After ${minutes12(l.startMinutes + l.graceMinutes)} counts as late${rules.latenessDraft ? ' (draft rule)' : ''}.`;
}

type Props = {
  code: string | null;
  person: CheckInPerson;
  today: Today | null;
  rules: RuleNote | null;
};

/** Phone check-in (canvas MobileCheckIn): scan the door code, see who was recorded and how. */
export function CheckIn({ code, person, today: initialToday, rules }: Props) {
  const [state, setState] = useState<State>(code ? { kind: 'working' } : { kind: 'ready' });
  const [today, setToday] = useState<Today | null>(initialToday);
  const [checkingOut, setCheckingOut] = useState(Boolean(initialToday?.checkedIn));
  const [toast, setToast] = useState<ToastState>(null);
  const blocker = useSyncExternalStore(noop, cameraBlocker, () => null);
  const started = useRef(false);
  const tick = useTick();
  const closeToast = useCallback(() => setToast(null), []);

  const submit = async (value: string) => {
    setState({ kind: 'working' });
    const result = await postJson<{ checkIn: CheckInResult }>('/api/v1/attendance/check-in', { code: value, requestId: requestIdFor(value) });
    // The code has done its job: take it out of the address bar.
    window.history.replaceState(null, '', '/check-in');
    if (result.ok) {
      const r = result.data.checkIn;
      setState({ kind: 'done', result: r });
      setToday((t) => (r.kind === 'in' ? { checkedIn: true, firstIn: t?.firstIn ?? r.at, lastScanAt: r.at } : { checkedIn: false, firstIn: t?.firstIn ?? null, lastScanAt: r.at }));
      setCheckingOut(r.kind === 'in');
      setToast(
        r.kind === 'in'
          ? { title: 'Checked in', message: `Checked in at ${clock12(r.at)} at ${r.place}.` }
          : { title: 'Checked out', message: `Checked out at ${clock12(r.at)}. See you tomorrow.` },
      );
    } else if (result.status === 409 || result.status === 429) setState({ kind: 'refused', code: result.code, message: result.message });
    else setState({ kind: 'error', message: result.message });
  };

  useEffect(() => {
    if (!code || started.current) return;
    started.current = true;
    // Runs once, for the code the page was opened with.
    void submit(code);
  }, [code]);

  const scan = () => {
    setToast(null);
    setState(blocker ? { kind: 'camera', problem: blocker } : { kind: 'scanning' });
  };

  const now = tick ? new Date(tick * 30_000) : null;
  const todayBadge = !today ? null : today.checkedIn ? (
    <span className="badge b-success">Checked in · {today.firstIn ? clock12(today.firstIn) : ''}</span>
  ) : today.lastScanAt ? (
    <span className="badge b-brand">Checked out · {clock12(today.lastScanAt)}</span>
  ) : (
    <span className="badge">Not checked in yet</span>
  );

  return (
    <div className="checkin">
      <header className="ci-top">
        <span className="ci-sub">{now ? `${dayHeading(now)} · ${clock12(now.toISOString())}` : '\u00a0'}</span>
        <h1 className="ci-name">Check in · {person.name}</h1>
        {person.department && <span className="ci-sub">{person.department}</span>}
      </header>

      <div className="ci-content">
        {state.kind === 'ready' && (
          <>
            {(todayBadge || rules) && (
              <div className="ci-panel">
                {todayBadge && (
                  <span className="ci-row">
                    <span>Today</span>
                    {todayBadge}
                  </span>
                )}
                {rules && <span className="t-sm muted-2">{phoneRuleLine(rules)}</span>}
              </div>
            )}
            <button type="button" className="btn btn-primary ci-big" onClick={scan}>
              <Icon name="scan" className="ico ico-lg" />
              Scan the door code
            </button>
            <p className="ci-note">At the office: scan the code on the reception screen.</p>
          </>
        )}

        {state.kind === 'scanning' && (
          <>
            <QrScanner
              hint={checkingOut ? 'Point at the code on the reception screen to check out' : 'Point at the code on the reception screen'}
              onResult={(text) => void submit(codeFrom(text))}
              onProblem={(problem) => setState({ kind: 'camera', problem })}
            />
            <button type="button" className="btn btn-ghost" onClick={() => setState({ kind: 'ready' })}>
              Cancel
            </button>
          </>
        )}

        {state.kind === 'working' && (
          <div className="ci-panel text-center" aria-live="polite">
            <strong className="ci-title">Checking…</strong>
          </div>
        )}

        {state.kind === 'done' && (
          <Done
            result={state.result}
            person={person}
            onToast={setToast}
            onCheckOut={() => {
              setCheckingOut(true);
              scan();
            }}
          />
        )}

        {state.kind === 'refused' &&
          (state.code === 'device_tied' ? (
            <OtherPhone name={person.name} onToast={setToast} />
          ) : (
            <>
              <div className="ci-panel text-center" role="alert">
                <span className="state-ico no">
                  <Icon name="alert" className="ico" />
                </span>
                <strong className="ci-title">{RESCAN.has(state.code) ? 'That code didn’t work' : 'Not recorded'}</strong>
                <p className="t-body muted-2 m-0">{state.message}</p>
                <p className="t-sm muted m-0">{checkingOut ? 'You are not checked out yet.' : 'You are not checked in yet.'}</p>
              </div>
              <button type="button" className="btn btn-primary ci-big" onClick={scan}>
                Scan the screen again
              </button>
            </>
          ))}

        {state.kind === 'camera' && (
          <>
            <div className="ci-panel text-center" role="alert">
              <span className="state-ico inf">
                <Icon name="scan" className="ico" />
              </span>
              <strong className="ci-title">The camera didn’t open</strong>
              <p className="t-body muted-2 m-0">{CAMERA_MESSAGES[state.problem]}</p>
            </div>
            {(state.problem === 'denied' || state.problem === 'failed') && (
              <button type="button" className="btn btn-primary ci-big" onClick={scan}>
                Try again
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={() => setState({ kind: 'ready' })}>
              Back
            </button>
          </>
        )}

        {state.kind === 'error' && (
          <>
            <div className="ci-panel text-center" role="alert">
              <span className="state-ico no">
                <Icon name="alert" className="ico" />
              </span>
              <strong className="ci-title">That didn’t go through</strong>
              <p className="t-body muted-2 m-0">{state.message}</p>
            </div>
            <button type="button" className="btn btn-primary ci-big" onClick={scan}>
              Scan the screen again
            </button>
          </>
        )}
      </div>

      <nav className="ci-tabbar" aria-label="App">
        <Link href="/check-in" aria-current="page">
          <Icon name="scan" />
          Check in
        </Link>
        <Link href="/attendance">
          <Icon name="me" />
          Me
        </Link>
      </nav>

      {toast && <Toast title={toast.title} message={toast.message} onClose={closeToast} />}
    </div>
  );
}

function Done({ result, person, onToast, onCheckOut }: { result: CheckInResult; person: CheckInPerson; onToast: (t: ToastState) => void; onCheckOut: () => void }) {
  const [reason, setReason] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const send = async () => {
    if (!reason.trim()) return onToast({ title: 'No reason added', message: 'Nothing to send: the reason is optional.' });
    setBusy(true);
    const r = await patchJson(`/api/v1/attendance/scans/${result.scanId}/late-reason`, { reason: reason.trim() });
    setBusy(false);
    if (!r.ok) return setError(r.message);
    setSent(true);
    setError('');
    onToast({ title: 'Reason sent', message: 'Your reason is with HR.' });
  };

  const isIn = result.kind === 'in';
  const badge = !isIn ? { label: 'Day complete', cls: 'b-brand' } : result.late ? { label: 'Late', cls: 'b-warning' } : { label: 'On time', cls: 'b-success' };

  return (
    <>
      <div className="ci-panel ci-done" aria-live="polite">
        {/* Who was recorded, as SmartSchool shows it after a scan. */}
        <Avatar userId={person.userId} name={person.name} photoUpdatedAt={person.photoUpdatedAt} gender={person.gender} className="ci-photo" />
        <span className="ci-person">
          <strong>{person.name}</strong>
          {person.staffId && <span className="mono t-sm muted-2">{person.staffId}</span>}
        </span>
        <strong className="ci-title">{isIn ? 'Checked in' : 'Checked out'}</strong>
        <span className={`badge ${badge.cls} self-center`}>{badge.label}</span>
        <div className="ci-rows">
          <span className="ci-row">
            <span>Time</span>
            <strong>{clock12(result.at)}</strong>
          </span>
          <span className="ci-row">
            <span>Where</span>
            <strong>{result.place}</strong>
          </span>
          <span className="ci-row">
            <span>How</span>
            <strong>{result.methodLabel}</strong>
          </span>
        </div>
      </div>

      {isIn && result.late && !sent && (
        <form
          className="ci-panel"
          onSubmit={(e) => {
            e.preventDefault();
            void send();
          }}
        >
          <label className="field">
            Add a reason (optional)
            <textarea className="textarea" rows={3} maxLength={200} placeholder="For example: the bus broke down." value={reason} onChange={(e) => setReason(e.target.value)} />
            <span className="hint">HR sees it with your check-in. It does not change the time.</span>
          </label>
          {error && <span className="err">{error}</span>}
          <button type="submit" className="btn btn-primary" disabled={busy}>
            Send reason
          </button>
        </form>
      )}

      {isIn && (
        <>
          <button type="button" className="btn btn-outline ci-big" onClick={onCheckOut}>
            Check out
          </button>
          <p className="ci-note">Check out the same way at the end of the day: scan the door code at the office.</p>
        </>
      )}
    </>
  );
}

function OtherPhone({ name, onToast }: { name: string; onToast: (t: ToastState) => void }) {
  const [asked, setAsked] = useState(false);
  const [error, setError] = useState('');
  const ask = async () => {
    const r = await postJson<{ status: string }>('/api/v1/attendance/me/phone-request', {});
    if (!r.ok) return setError(r.message);
    setAsked(true);
    setError('');
    onToast({ title: 'Request sent', message: 'Your request is with HR. Scan again once it has been moved.' });
  };
  return (
    <>
      <div className="ci-panel text-center" role="alert">
        <span className="state-ico inf">
          <Icon name="phone" className="ico" />
        </span>
        <strong className="ci-title">Your account checks in from another phone</strong>
        <p className="t-body muted-2 m-0">
          Check-ins for {name} are tied to the phone first used to check in. This stops anyone checking in for a colleague. If you have a new phone, HR can move it.
        </p>
      </div>
      {asked && <span className="badge b-info self-center">Request sent · with HR</span>}
      {error && <span className="err text-center">{error}</span>}
      <button type="button" className="btn btn-primary ci-big" onClick={() => void ask()} disabled={asked}>
        Ask HR to move it to this phone
      </button>
      <p className="ci-note">Until then, check in from your usual phone, or ask HR to record today for you.</p>
    </>
  );
}
