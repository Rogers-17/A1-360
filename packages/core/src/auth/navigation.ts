import { can, type PermissionMap } from './permissions';
import type { PermissionCode } from './registry';

/**
 * Sidebar modules, after Palm Nova's accounts/navigation.py. A module shows
 * when the user holds any of its targets and links to the first target they
 * hold. Targets whose screen is not built yet (`built: false`) are skipped,
 * so links are hidden, never dead. Hiding is a convenience: the API checks
 * the same code on every request.
 */
export type NavTarget = { code: PermissionCode; href: string; label: string; built: boolean };
export type NavModule = { key: string; label: string; icon: string; targets: NavTarget[] };

const t = (code: PermissionCode, href: string, label: string, built = false): NavTarget => ({
  code,
  href,
  label,
  built,
});

export const NAV_MODULES: NavModule[] = [
  { key: 'dashboard', label: 'Dashboard', icon: 'dashboard', targets: [t('view_dashboard', '/', 'Home', true)] },
  {
    key: 'tickets',
    label: 'Customers & Tickets',
    icon: 'tickets',
    targets: [t('view_ticket_status', '/tickets', 'Tickets'), t('view_customers', '/customers', 'Customers')],
  },
  { key: 'projects', label: 'Projects', icon: 'projects', targets: [t('view_projects', '/projects', 'Projects')] },
  {
    key: 'field',
    label: 'Field Jobs',
    icon: 'field',
    targets: [
      t('view_field_jobs', '/field-jobs', 'Job board'),
      t('view_own_job_list', '/field-jobs/mine', 'My jobs'),
      t('review_assessment', '/approvals', 'Approvals'),
    ],
  },
  {
    key: 'finance',
    label: 'Finance',
    icon: 'finance',
    targets: [
      t('view_invoices', '/finance/invoices', 'Invoices'),
      t('view_quotations', '/finance/quotations', 'Quotations'),
    ],
  },
  { key: 'reports', label: 'Reports', icon: 'reports', targets: [t('view_reports', '/reports', 'Reports')] },
  {
    key: 'hr',
    label: 'HR',
    icon: 'hr',
    targets: [
      t('view_employees', '/hr/employees', 'Employees', true),
      t('manage_employees', '/hr/departments', 'Departments', true),
      t('view_attendance_records', '/hr/attendance', 'Attendance', true),
      t('manage_attendance_codes', '/hr/check-in-codes', 'Check-in codes', true),
      t('clock_in_out', '/attendance', 'My attendance', true),
      t('request_leave', '/hr/leave/mine', 'My leave'),
    ],
  },
  {
    key: 'settings',
    label: 'Settings',
    icon: 'settings',
    targets: [
      t('manage_users', '/settings/users', 'Users', true),
      t('manage_roles', '/settings/roles', 'Roles', true),
      t('manage_company_details', '/settings/company', 'Company', true),
      t('manage_company_details', '/settings/policy', 'Policy', true),
      t('manage_service_types', '/settings/service-types', 'Service types', true),
      t('manage_status_lists', '/settings/status-lists', 'Status lists', true),
      t('manage_company_details', '/settings/numbering', 'Numbering', true),
      t('view_audit_log', '/settings/audit', 'Audit log', true),
    ],
  },
];

export type ResolvedNavModule = {
  key: string;
  label: string;
  icon: string;
  href: string;
  links: { href: string; label: string }[];
};

/** The modules this user sees, with only built links they may open. */
export function navigationFor(map: PermissionMap, modules = NAV_MODULES): ResolvedNavModule[] {
  const out: ResolvedNavModule[] = [];
  for (const mod of modules) {
    const links = mod.targets
      .filter((target) => target.built && can(map, target.code))
      .map(({ href, label }) => ({ href, label }));
    const first = links[0];
    if (first) out.push({ key: mod.key, label: mod.label, icon: mod.icon, href: first.href, links });
  }
  return out;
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
