import { SignInForm } from './SignInForm';

export const metadata = { title: 'Sign in' };

export default async function SignInPage({ searchParams }: PageProps<'/sign-in'>) {
  const { reason } = await searchParams;
  return (
    <div className="grid min-h-dvh grid-cols-1 bg-bg md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <aside
        className="relative flex flex-col gap-4 overflow-hidden bg-navy-900 px-5 py-6 text-white md:gap-7 md:px-8 md:py-10 lg:px-14 lg:py-12"
        aria-label="About A1 360"
      >
        <span
          aria-hidden="true"
          className="absolute -right-[120px] -bottom-[120px] size-[360px] rounded-full border-[56px] border-navy-800"
        />
        <div className="flex items-center gap-3 text-lg font-semibold">
          <span className="grid size-10 place-items-center rounded-[10px] bg-accent text-[15px] font-bold text-navy-900" aria-hidden="true">
            A1
          </span>
          A1 360
        </div>
        <div className="relative z-10 flex flex-col gap-3.5">
          <span className="h-1 w-12 rounded-sm bg-accent" aria-hidden="true" />
          <h1 className="t-display">
            One place to run <span className="px-0.5 shadow-[inset_0_-10px_0_#3B3577]">A-1 Engineering</span>
          </h1>
          <p className="hidden max-w-[420px] text-sm text-navy-200 md:block">
            Jobs, projects, stock, people and money for A-1 Technical Engineering Solutions Ltd. Staff accounts are made
            by HR; there is no self sign-up.
          </p>
        </div>
        <p className="relative z-10 mt-auto hidden text-xs text-[#A9A6C4] md:block">
          A-1 Technical Engineering Solutions Ltd · Monrovia, Liberia
        </p>
      </aside>

      <main className="flex flex-col items-center px-6 py-8">
        <SignInForm expired={reason === 'expired'} />
      </main>
    </div>
  );
}
