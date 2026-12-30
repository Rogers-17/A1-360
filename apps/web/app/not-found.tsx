import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-bg px-6">
      <div className="card flex max-w-md flex-col items-center gap-3 p-10 text-center">
        <p className="t-label">Error 404</p>
        <h1 className="t-h1">Page not found</h1>
        <p className="text-sm text-ink-3">The link may be old, or the page has moved.</p>
        <Link href="/" className="btn btn-primary mt-2">
          Go to Home
        </Link>
      </div>
    </div>
  );
}
