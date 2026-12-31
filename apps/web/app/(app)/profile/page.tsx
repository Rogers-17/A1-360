import Link from 'next/link';
import type { ActivityEntry, DocumentAccess, DocumentView, OwnProfile, SecurityInfo, StaffCardView } from '@a1/core/services';
import { DocumentsPanel } from '@/components/people/DocumentsPanel';
import { IdentityCard } from '@/components/people/IdentityCard';
import { PhotoUploader } from '@/components/people/PhotoUploader';
import { ProfileForm } from '@/components/people/ProfileForm';
import { LoadError } from '@/components/settings/LoadError';
import { EmptyState } from '@/components/ui/EmptyState';
import { Pager } from '@/components/ui/Pager';
import { firstParam, formatDate, formatDateTime, roleLabel } from '@/lib/format';
import { CONTRACT_LABELS } from '@/lib/people-labels';
import { apiGet, getMe } from '@/lib/server-api';

export const metadata = { title: 'My profile' };

const TABS = [
  { key: 'details', label: 'Details' },
  { key: 'documents', label: 'My documents' },
  { key: 'security', label: 'Sign-in and security' },
  { key: 'activity', label: 'My activity' },
] as const;
type Tab = (typeof TABS)[number]['key'];

/** The signed-in person's own page. Everyone has one; it needs no permission. */
export default async function ProfilePage({ searchParams }: PageProps<'/profile'>) {
  const me = await getMe();
  const sp = await searchParams;
  const tab: Tab = TABS.some((t) => t.key === firstParam(sp.tab)) ? (firstParam(sp.tab) as Tab) : 'details';

  return (
    <div className="page max-w-[960px]!">
      <div>
        <h1 className="t-h1">My profile</h1>
        <p className="mt-1 text-sm text-ink-3">
          {me.email} · {roleLabel(me.roles)}
        </p>
      </div>
      <nav className="tabs" aria-label="Profile sections">
        {TABS.map((t) => (
          <Link key={t.key} href={t.key === 'details' ? '/profile' : `/profile?tab=${t.key}`} aria-current={t.key === tab ? 'page' : undefined}>
            {t.label}
          </Link>
        ))}
      </nav>
      {tab === 'details' && <Details userId={me.id} />}
      {tab === 'documents' && <Documents />}
      {tab === 'security' && <Security />}
      {tab === 'activity' && <Activity page={Math.max(1, Number.parseInt(firstParam(sp.page), 10) || 1)} />}
    </div>
  );
}

async function Details({ userId }: { userId: string }) {
  const [result, card] = await Promise.all([apiGet<{ profile: OwnProfile }>('/api/v1/profile'), apiGet<{ card: StaffCardView | null }>('/api/v1/profile/staff-card')]);
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  const p = result.data.profile;
  const ownCard = card.ok ? card.data.card : null;
  const sections = (
    <>
      <section className="card flex flex-wrap items-center gap-5 p-5" aria-label="Photo">
        <PhotoUploader userId={userId} name={p.name} photoUpdatedAt={p.photo?.updatedAt ?? null} />
      </section>
      <section className="card" aria-labelledby="work-title">
        <div className="card-head">
          <h2 id="work-title" className="t-h3">
            Work details
          </h2>
          <span className="text-[13px] text-ink-3">Kept by HR. Ask them if something is wrong.</span>
        </div>
        {p.employee ? (
          <dl className="dl p-5">
            <dt>Staff ID</dt>
            <dd className="mono">{p.employee.staffId}</dd>
            <dt>Job title</dt>
            <dd>{p.employee.jobTitle || '—'}</dd>
            <dt>Department</dt>
            <dd>{p.employee.department ?? '—'}</dd>
            <dt>Reports to</dt>
            <dd>{p.employee.supervisor ?? '—'}</dd>
            <dt>Started</dt>
            <dd>{formatDate(p.employee.startDate)}</dd>
            <dt>Contract</dt>
            <dd>
              {CONTRACT_LABELS[p.employee.contractType] ?? p.employee.contractType}
              {p.employee.contractEndsOn && ` · ends ${formatDate(p.employee.contractEndsOn)}`}
            </dd>
            {p.employee.probationEndsOn && (
              <>
                <dt>Probation ends</dt>
                <dd>{formatDate(p.employee.probationEndsOn)}</dd>
              </>
            )}
            <dt>Works at</dt>
            <dd>{p.employee.workLocation || '—'}</dd>
            <dt>Qualifications</dt>
            <dd className="whitespace-pre-line">{p.employee.qualification || '—'}</dd>
            <dt>Experience</dt>
            <dd className="whitespace-pre-line">{p.employee.workExperience || '—'}</dd>
          </dl>
        ) : (
          <p className="p-5 text-sm text-ink-3">You are not on the staff register.</p>
        )}
      </section>
      {p.pay && (
        <section className="card" aria-labelledby="pay-title">
          <div className="card-head">
            <h2 id="pay-title" className="t-h3">
              Bank and tax
            </h2>
            <span className="text-[13px] text-ink-3">Kept by HR. Tell HR if these change.</span>
          </div>
          <dl className="dl p-5">
            <dt>Bank</dt>
            <dd>{[p.pay.bankName, p.pay.bankBranch].filter(Boolean).join(', ') || '—'}</dd>
            <dt>Account</dt>
            <dd>{p.pay.accountNumber ? `${p.pay.accountName ? `${p.pay.accountName} · ` : ''}${p.pay.accountNumber}` : '—'}</dd>
            <dt>NASSCORP number</dt>
            <dd>{p.pay.socialSecurityNo || '—'}</dd>
            <dt>Tax ID (TIN)</dt>
            <dd>{p.pay.taxId || '—'}</dd>
          </dl>
        </section>
      )}
      <ProfileForm key={JSON.stringify(p.details)} details={p.details} />
    </>
  );
  if (!p.employee) return sections;
  // The same identity card as the staff record, with my own QR code to print.
  return (
    <div className="profile-grid">
      <IdentityCard
        heading="h2"
        userId={userId}
        name={p.name}
        staffId={p.employee.staffId}
        photoUpdatedAt={p.photo?.updatedAt ?? null}
        gender={p.details.gender}
        rows={[
          ['Staff ID', p.employee.staffId],
          ['Role', roleLabel(p.roles)],
          ['Designation', p.employee.jobTitle || '—'],
          ['Department', p.employee.department ?? '—'],
          ['Contract type', CONTRACT_LABELS[p.employee.contractType] ?? p.employee.contractType],
          ['Date of joining', formatDate(p.employee.startDate)],
        ]}
        card={ownCard}
        cardError={!card.ok ? 'The QR code could not be loaded. Reload the page; if it keeps failing, tell the administrator.' : undefined}
        footer={
          ownCard?.svg && (
            <Link href="/profile/card" className="btn btn-outline btn-sm">
              Print my ID card
            </Link>
          )
        }
      />
      <div className="stack">{sections}</div>
    </div>
  );
}

async function Documents() {
  const profile = await apiGet<{ profile: OwnProfile }>('/api/v1/profile');
  if (!profile.ok) return <LoadError status={profile.status} body={profile.body} />;
  const employee = profile.data.profile.employee;
  if (!employee) return <EmptyState title="You are not on the staff register, so there are no documents to show." />;
  const docs = await apiGet<{ documents: DocumentView[]; access: DocumentAccess }>(`/api/v1/employees/${employee.id}/documents`);
  if (!docs.ok) return <LoadError status={docs.status} body={docs.body} />;
  return (
    <DocumentsPanel
      employeeId={employee.id}
      documents={docs.data.documents}
      access={docs.data.access}
      note="You can add your CV and ID. HR adds the rest. Seen by you, HR and your supervisor (contracts: you and HR only)."
    />
  );
}

async function Security() {
  const result = await apiGet<{ security: SecurityInfo }>('/api/v1/profile/security');
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  const s = result.data.security;
  return (
    <section className="card" aria-labelledby="sec-title">
      <div className="card-head">
        <h2 id="sec-title" className="t-h3">
          Sign-in and security
        </h2>
        <Link href="/change-password" className="btn btn-primary btn-sm">
          Change password
        </Link>
      </div>
      <dl className="dl p-5">
        <dt>Sign-in email</dt>
        <dd>{s.email}</dd>
        <dt>Last sign-in</dt>
        <dd>{s.lastSignInAt ? formatDateTime(s.lastSignInAt) : 'This is your first'}</dd>
        <dt>Wrong passwords in a row</dt>
        <dd>
          {s.failedSignIns === 0 ? 'None' : s.failedSignIns}
          <span className="hint block">After 5 in a row the account locks for 15 minutes.</span>
        </dd>
        <dt>Account opened</dt>
        <dd>{formatDateTime(s.createdAt)}</dd>
      </dl>
      <p className="border-t border-line px-5 py-4 text-[13px] text-ink-3">
        Changing your password signs you out on every other device. To change your sign-in email, ask an administrator.
      </p>
    </section>
  );
}

async function Activity({ page }: { page: number }) {
  const result = await apiGet<{ rows: ActivityEntry[]; total: number; page: number; pageSize: number }>(`/api/v1/profile/activity?page=${page}`);
  if (!result.ok) return <LoadError status={result.status} body={result.body} />;
  const { rows, total, pageSize } = result.data;
  return (
    <section className="card" aria-labelledby="act-title">
      <div className="card-head">
        <h2 id="act-title" className="t-h3">
          My activity
        </h2>
        <span className="text-[13px] text-ink-3">What you did, and what others changed on your account.</span>
      </div>
      {rows.length === 0 ? (
        <EmptyState title="Nothing recorded yet." />
      ) : (
        <ol>
          {rows.map((r) => (
            <li key={r.id} className="flex flex-col gap-0.5 border-b border-line px-5 py-3 last:border-b-0">
              <span className="text-sm text-ink">{r.summary}</span>
              <span className="text-xs text-ink-3">
                {formatDateTime(r.at)}
                {!r.byMe && ` · by ${r.by ?? 'the system'}`}
              </span>
            </li>
          ))}
        </ol>
      )}
      <Pager basePath="/profile" page={result.data.page} pageSize={pageSize} total={total} params={{ tab: 'activity' }} noun="entries" />
    </section>
  );
}
