import Link from 'next/link';
import { getMe } from '@/lib/server-api';
import { ChangePasswordForm } from './ChangePasswordForm';

export const metadata = { title: 'Change password' };

export default async function ChangePasswordPage() {
  const user = await getMe();
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-bg px-6 py-8">
      <section
        className="flex w-full max-w-[420px] flex-col gap-4 rounded-lg border border-line bg-white p-6 shadow-md md:p-8"
        aria-labelledby="cp-title"
      >
        <div className="flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-[10px] bg-accent text-[15px] font-bold text-navy-900" aria-hidden="true">
            A1
          </span>
          <div>
            <h1 id="cp-title" className="t-h1">
              {user.mustChangePassword ? 'Choose your password' : 'Change password'}
            </h1>
            <p className="text-[13px] text-ink-3">{user.email}</p>
          </div>
        </div>
        {user.mustChangePassword && (
          <div className="alert alert-info" role="status">
            You signed in with a temporary password. Choose your own before you continue.
          </div>
        )}
        <ChangePasswordForm email={user.email} />
        {!user.mustChangePassword && (
          <Link href="/" className="text-center text-[13px]">
            Back to Home
          </Link>
        )}
      </section>
    </div>
  );
}
