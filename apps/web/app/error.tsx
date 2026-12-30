'use client';

export default function ErrorPage({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg px-6">
      <div className="card flex max-w-md flex-col items-center gap-3 p-10 text-center">
        <p className="t-label">Something went wrong</p>
        <h1 className="t-h1">This page could not load</h1>
        <p className="text-sm text-ink-3">
          Try again. If it keeps happening, tell an Admin what you were doing and the time it happened.
        </p>
        <button type="button" className="btn btn-primary mt-2" onClick={reset}>
          Try again
        </button>
      </div>
    </div>
  );
}
