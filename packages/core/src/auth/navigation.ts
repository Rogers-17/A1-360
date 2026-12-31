import { can, type PermissionMap } from './permissions';
import type { PermissionCode } from './registry';

/**
 * Sidebar groups and items, as the design canvas lists them (Sidebar.dc.html):
 * same names, same order. A group shows when the user holds any of its built
 * items, and links to the first one they hold. Items whose screen is not built
 * yet (`built: false`) are skipped, so links are hidden, never dead. Hiding is
 * a convenience: the API checks the same code on every request. Items marked
 * "not in the canvas" are built screens the canvas has no place for; they sit
 * at the end of their group until Rogers places them.
 */
export type NavTarget = {
  code: PermissionCode;
  href: string;
  label: string;
  built: boolean;
  /** Used when the user lacks `code`: the first alternative they hold. */
  alt?: { code: PermissionCode; href: string }[];
  /** Other paths that belong to this item (shown as current). */
  match?: string[];
};
export type NavModule = { key: string; label: string; icon: string; targets: NavTarget[] };

const t = (
  code: PermissionCode,
  href: string,
  label: string,
  built = false,
  extra: Pick<NavTarget, 'alt' | 'match'> = {},
): NavTarget => ({ code, href, label, built, ...extra });

export const NAV_MODULES: NavModule[] = [
  {
    key: 'overview',
    label: 'Overview',
    icon: 'overview',
    targets: [
      t('view_dashboard', '/', 'Home', true),
      t('view_executive_dashboard', '/command-centre', 'Command centre'),
      t('review_assessment', '/approvals', 'Approvals'),
    ],
  },
  {
    key: 'finance',
    label: 'Finance & Accounting',
    icon: 'finance',
    targets: [t('view_invoices', '/finance/invoices', 'Invoices'), t('view_financial_reports', '/finance/reports', 'Financial reports')],
  },
  {
    key: 'sales',
    label: 'Sales & CRM',
    icon: 'sales',
    targets: [t('view_quotations', '/sales/proposals', 'Proposals'), t('view_customers', '/customers', 'Customers')],
  },
  {
    key: 'service',
    label: 'Customer Service',
    icon: 'service',
    targets: [t('view_ticket_status', '/tickets', 'Tickets')],
  },
  {
    key: 'projects',
    label: 'Projects & Engineering',
    icon: 'projects',
    targets: [t('view_projects', '/projects', 'Projects'), t('submit_assessment', '/projects/assessments', 'Site assessments')],
  },
  {
    key: 'field',
    label: 'Field Operations',
    icon: 'field',
    targets: [t('schedule_field_job', '/field/dispatch', 'Dispatch board'), t('view_own_job_list', '/field/jobs', 'Field jobs')],
  },
  {
    key: 'hr',
    label: 'Human Resources',
    icon: 'hr',
    targets: [
      t('view_employees', '/hr/employees', 'Employees', true),
      t('view_attendance_records', '/hr/attendance', 'Attendance', true),
      t('view_leave', '/hr/leave', 'Leave'),
      t('manage_attendance_codes', '/hr/check-in-codes', 'Check-in codes', true),
      t('clock_in_out', '/check-in', 'Check in', true),
      t('request_leave', '/leave', 'My leave'),
      t('clock_in_out', '/attendance', 'My attendance', true),
      // Not in the canvas: kept at the end of the group until placed.
      t('manage_employees', '/hr/departments', 'Departments', true),
    ],
  },
  {
    key: 'reports',
    label: 'Reports & Analytics',
    icon: 'reports',
    targets: [t('view_reports', '/reports', 'Report library')],
  },
  {
    key: 'settings',
    label: 'Settings',
    icon: 'settings',
    targets: [
      t('manage_users', '/settings/users', 'Users and roles', true, {
        alt: [{ code: 'manage_roles', href: '/settings/roles' }],
        match: ['/settings/roles'],
      }),
      t('manage_company_details', '/settings/company', 'Company settings', true),
      t('manage_company_details', '/settings/numbering', 'Numbering', true),
      t('view_audit_log', '/settings/audit', 'Audit log', true),
      // Not in the canvas: kept at the end of the group until placed.
      t('manage_company_details', '/settings/policy', 'Policy', true),
      t('manage_service_types', '/settings/service-types', 'Service types', true),
      t('manage_status_lists', '/settings/status-lists', 'Status lists', true),
    ],
  },
];

export type NavLink = { href: string; label: string; match: string[] };

export type ResolvedNavModule = {
  key: string;
  label: string;
  icon: string;
  href: string;
  links: NavLink[];
};

/** The modules this user sees, with only built links they may open. */
export function navigationFor(map: PermissionMap, modules = NAV_MODULES): ResolvedNavModule[] {
  const out: ResolvedNavModule[] = [];
  for (const mod of modules) {
    const links: NavLink[] = [];
    for (const target of mod.targets) {
      if (!target.built) continue;
      const href = can(map, target.code) ? target.href : target.alt?.find((a) => can(map, a.code))?.href;
      if (!href) continue;
      const others = [target.href, ...(target.alt ?? []).map((a) => a.href), ...(target.match ?? [])].filter((p) => p !== href);
      links.push({ href, label: target.label, match: others });
    }
    const first = links[0];
    if (first) out.push({ key: mod.key, label: mod.label, icon: mod.icon, href: first.href, links });
  }
  return out;
}

/** Is this path the link's page, or a page under it? */
export function isNavCurrent(pathname: string, link: Pick<NavLink, 'href' | 'match'>): boolean {
  return [link.href, ...link.match].some((href) =>
    href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`),
  );
}

/** Which permission a web page needs. Pages not listed only need a session. */
export const PAGE_PERMISSIONS: Record<string, PermissionCode> = {
  '/settings/users': 'manage_users',
  '/settings/roles': 'manage_roles',
  '/hr/employees': 'view_employees',
  '/hr/departments': 'manage_employees',
  '/hr/attendance': 'view_attendance_records',
  '/hr/check-in-codes': 'manage_attendance_codes',
  '/attendance': 'clock_in_out',
  '/check-in': 'clock_in_out',
  '/settings/company': 'manage_company_details',
  '/settings/policy': 'manage_company_details',
  '/settings/service-types': 'manage_service_types',
  '/settings/status-lists': 'manage_status_lists',
  '/settings/numbering': 'manage_company_details',
  '/settings/audit': 'view_audit_log',
};
