'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { EmployeeFacets, EmployeeRow } from '@a1/core/services';
import { Avatar } from '@/components/ui/Avatar';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Icon } from '@/components/ui/Icon';
import { Toast } from '@/components/ui/Toast';
import { getJson, postJson } from '@/lib/client-api';
import { formatMonthYear, queryString } from '@/lib/format';
import { EMPLOYMENT_STATUS } from '@/lib/people-labels';
import { EmployeeDrawer } from './EmployeeDrawer';

export type DirectorySort = 'name' | '-name' | 'department' | '-department';
export type DirectoryQuery = { q: string; departmentId: string; status: 'active' | 'left'; sort: DirectorySort };
type ListPage = { rows: EmployeeRow[]; total: number; page: number; pageSize: number };

type Props = {
  first: ListPage;
  facets: EmployeeFacets;
  query: DirectoryQuery;
  /** manage_employees: Edit details and End employment in the row menu (the API still checks the scope). */
  canManage: boolean;
  /** Supervisors with team scope: nobody reports to them yet reads differently from an empty register. */
  teamOnly: boolean;
};

/** The URL of the list for these filters; defaults are left out. */
export function directoryHref(query: DirectoryQuery): string {
  return `/hr/employees${queryString({
    q: query.q,
    departmentId: query.departmentId,
    status: query.status === 'left' ? 'left' : undefined,
    sort: query.sort === 'name' ? undefined : query.sort,
  })}`;
}

/** HR → Employees (canvas HR.dc.html, Employees tab). The first page comes from the server; the rest load as you scroll. */
export function EmployeeDirectory({ first, facets, query, canManage, teamOnly }: Props) {
  const router = useRouter();
  const [text, setText] = useState(query.q);
  const [rows, setRows] = useState(first.rows);
  const [page, setPage] = useState(first.page);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  // A new first page (other filters, or a refresh after a change) starts the list again.
  const [shown, setShown] = useState(first);
  if (shown !== first) {
    setShown(first);
    setRows(first.rows);
    setPage(first.page);
    setLoadError('');
  }

  const [menu, setMenu] = useState<{ id: number; top: number; right: number; up: boolean } | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const menuButton = useRef<HTMLElement | null>(null);
  const [ending, setEnding] = useState<EmployeeRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [endError, setEndError] = useState('');
  const [toast, setToast] = useState('');
  const closeToast = useCallback(() => setToast(''), []);

  const go = useCallback((next: Partial<DirectoryQuery>) => router.replace(directoryHref({ ...query, ...next }), { scroll: false }), [router, query]);

  // Search as you type, a moment after the last key.
  useEffect(() => {
    const q = text.trim().slice(0, 100);
    if (q === query.q) return;
    const timer = window.setTimeout(() => go({ q }), 300);
    return () => window.clearTimeout(timer);
  }, [text, query.q, go]);

  // The rest load as you scroll.
  const sentinel = useRef<HTMLDivElement>(null);
  const more = rows.length < first.total;
  const loadMore = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    const qs = queryString({
      q: query.q,
      departmentId: query.departmentId,
      status: query.status,
      sort: query.sort,
      page: page + 1,
      pageSize: first.pageSize,
    });
    const result = await getJson<ListPage>(`/api/v1/employees${qs}`);
    setLoading(false);
    if (!result.ok) {
      setLoadError(result.message);
      return;
    }
    setRows((current) => [...current, ...result.data.rows.filter((r) => !current.some((c) => c.id === r.id))]);
    setPage(result.data.page);
  }, [query, page, first.pageSize]);
  useEffect(() => {
    const node = sentinel.current;
    if (!node || !more || loading || loadError) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) void loadMore();
    }, { rootMargin: '200px' });
    observer.observe(node);
    return () => observer.disconnect();
  }, [more, loading, loadError, loadMore]);

  // The row menu closes on a click elsewhere, Escape, scrolling or resizing.
  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    const onClick = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest('[data-row-menu]')) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    window.addEventListener('scroll', close, true);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
      window.removeEventListener('scroll', close, true);
    };
  }, [menu]);

  const toggleMenu = (row: EmployeeRow, button: HTMLElement) => {
    if (menu?.id === row.id) return setMenu(null);
    menuButton.current = button;
    const r = button.getBoundingClientRect();
    const up = window.innerHeight - r.bottom < 200;
    setMenu({ id: row.id, top: up ? r.top - 4 : r.bottom + 4, right: window.innerWidth - r.right, up });
  };

  const openProfile = (row: EmployeeRow, from: HTMLElement | null) => {
    opener.current = from;
    setMenu(null);
    setOpenId(row.id);
  };
  const closeProfile = useCallback(() => {
    setOpenId(null);
    opener.current?.focus();
  }, []);

  const endEmployment = async (reason: string) => {
    if (!ending) return;
    setBusy(true);
    setEndError('');
    const result = await postJson(`/api/v1/employees/${ending.id}/end`, { reason });
    setBusy(false);
    if (!result.ok) {
      setEndError(result.fields.reason ?? result.message);
      return;
    }
    setToast(`${ending.name} has left the register.`);
    setEnding(null);
    router.refresh();
  };

  const sortHeader = (key: 'name' | 'department', label: string) => {
    const on = query.sort === key || query.sort === `-${key}`;
    const desc = query.sort === `-${key}`;
    return (
      <th scope="col" aria-sort={on ? (desc ? 'descending' : 'ascending') : 'none'}>
        <button type="button" className="sort" onClick={() => go({ sort: on && !desc ? (`-${key}` as DirectorySort) : key })}>
          {label} <span aria-hidden="true">{on ? (desc ? '↓' : '↑') : '↕'}</span>
        </button>
      </th>
    );
  };

  const filtered = Boolean(query.q || query.departmentId);
  const statusTotal = facets.totals[query.status];
  const openRow = rows.find((r) => r.id === openId) ?? null;
  const menuRow = menu ? rows.find((r) => r.id === menu.id) : undefined;

  return (
    <section className="card" aria-label="Employee directory" style={{ overflow: 'visible' }}>
      <div className="toolbar">
        <label className="search">
          <span className="sr">Search employees</span>
          <Icon name="search" />
          <input
            className="input"
            type="search"
            placeholder="Name, job or employee number"
            value={text}
            maxLength={100}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        {facets.departments.length > 0 && (
          <div className="segwrap">
            <div className="seg" role="group" aria-label="Department">
              <button type="button" aria-pressed={!query.departmentId} onClick={() => go({ departmentId: '' })}>
                All {statusTotal}
              </button>
              {facets.departments.map((d) => (
                <button key={d.id} type="button" aria-pressed={query.departmentId === String(d.id)} onClick={() => go({ departmentId: String(d.id) })}>
                  {d.name} {d.count}
                </button>
              ))}
            </div>
          </div>
        )}
        {facets.totals.left > 0 && (
          <div className="seg" role="group" aria-label="Status">
            <button type="button" aria-pressed={query.status === 'active'} onClick={() => go({ status: 'active', departmentId: '' })}>
              Current {facets.totals.active}
            </button>
            <button type="button" aria-pressed={query.status === 'left'} onClick={() => go({ status: 'left', departmentId: '' })}>
              Left {facets.totals.left}
            </button>
          </div>
        )}
      </div>

      {rows.length > 0 && (
        <>
          <div className="tscroll cardable">
            <table className="dt" style={{ minWidth: 900 }}>
              <thead>
                <tr>
                  {sortHeader('name', 'Name')}
                  <th scope="col">Job</th>
                  {sortHeader('department', 'Department')}
                  <th scope="col">Manager</th>
                  <th scope="col">Started</th>
                  <th scope="col">Status</th>
                  <th scope="col" style={{ width: 56 }}>
                    <span className="sr">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const status = EMPLOYMENT_STATUS[row.status];
                  return (
                    <tr key={row.id}>
                      <th scope="row">
                        <span className="inline-flex items-center gap-2.5">
                          <Avatar userId={row.userId} name={row.name} photoUpdatedAt={row.photoUpdatedAt} gender={row.gender} />
                          <span className="flex flex-col">
                            <button type="button" className="linkbtn" onClick={(e) => openProfile(row, e.currentTarget)}>
                              {row.name}
                            </button>
                            <span className="t-xs muted">{row.staffId}</span>
                          </span>
                        </span>
                      </th>
                      <td>{row.jobTitle || '—'}</td>
                      <td>{row.department?.name ?? '—'}</td>
                      <td>{row.supervisor?.name ?? '—'}</td>
                      <td>{formatMonthYear(row.startDate)}</td>
                      <td>
                        <span className={`badge ${status.tone}`}>{status.label}</span>
                      </td>
                      <td className="text-right">
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon btn-sm"
                          aria-label={`Actions for ${row.name}`}
                          aria-haspopup="menu"
                          aria-expanded={menu?.id === row.id}
                          data-row-menu
                          onClick={(e) => toggleMenu(row, e.currentTarget)}
                        >
                          <Icon name="more" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="rcards" aria-label="Employees">
            {rows.map((row) => {
              const status = EMPLOYMENT_STATUS[row.status];
              return (
                <button key={row.id} type="button" className="rcard rcard-col" onClick={(e) => openProfile(row, e.currentTarget)}>
                  <span className="flex justify-between gap-2">
                    <span className="t-body font-semibold">{row.name}</span>
                    <span className={`badge ${status.tone}`}>{status.label}</span>
                  </span>
                  <span className="t-sm muted">{[row.jobTitle, row.department?.name].filter(Boolean).join(' · ') || row.staffId}</span>
                </button>
              );
            })}
          </div>
        </>
      )}

      {rows.length === 0 &&
        (filtered ? (
          <div className="empty">
            <span className="halo">
              <Icon name="search" className="ico ico-lg" />
            </span>
            <h2 className="t-h3">No one matches</h2>
            <p className="t-sm muted m-0">Try another name, or show all departments.</p>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => {
                setText('');
                go({ q: '', departmentId: '' });
              }}
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="empty">
            <h2 className="t-h3">{query.status === 'left' ? 'Nobody has left.' : teamOnly ? 'Nobody reports to you yet.' : 'The register is empty.'}</h2>
          </div>
        ))}

      {rows.length > 0 && (
        <div className="pager">
          <span>
            {rows.length} shown · {first.total} {query.status === 'left' ? 'who left' : first.total === 1 ? 'employee' : 'employees'} in total
          </span>
          {loadError ? (
            <span className="inline-flex items-center gap-2">
              <span className="t-xs" role="alert">
                {loadError}
              </span>
              <button type="button" className="btn btn-outline btn-sm" onClick={() => void loadMore()}>
                Try again
              </button>
            </span>
          ) : (
            more && <span className="t-xs muted">{loading ? 'Loading…' : 'The rest load as you scroll'}</span>
          )}
          <div ref={sentinel} aria-hidden="true" />
        </div>
      )}

      {menu && menuRow && (
        <div
          className="menu"
          role="menu"
          data-row-menu
          style={{ position: 'fixed', right: menu.right, zIndex: 25, ...(menu.up ? { bottom: window.innerHeight - menu.top } : { top: menu.top }) }}
        >
          <button type="button" className="menu-item" role="menuitem" onClick={() => openProfile(menuRow, menuButton.current)}>
            View profile
          </button>
          {canManage && (
            <Link className="menu-item" role="menuitem" href={`/hr/employees/${menuRow.id}#edit-record`}>
              Edit details
            </Link>
          )}
          {canManage && menuRow.isActive && (
            <>
              <div className="menu-sep" />
              <button
                type="button"
                className="menu-item text-danger"
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  setEndError('');
                  setEnding(menuRow);
                }}
              >
                End employment…
              </button>
            </>
          )}
        </div>
      )}

      {openRow && <EmployeeDrawer row={openRow} onClose={closeProfile} />}

      <ConfirmDialog
        open={ending !== null}
        title={ending ? `End ${ending.name}’s employment?` : ''}
        body="They leave the register, their account is closed and they are signed out everywhere. Their records and history stay."
        confirmLabel="End employment"
        danger
        askReason="required"
        busy={busy}
        error={endError}
        onConfirm={(reason) => void endEmployment(reason)}
        onCancel={() => {
          setEnding(null);
          setEndError('');
        }}
      />
      {toast && <Toast message={toast} onClose={closeToast} />}
    </section>
  );
}
