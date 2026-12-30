import { can, type PermissionMap } from './permissions';
import type { PermissionCode } from './registry';

/**
 * Which placeholder home a user lands on (P0 decision 9). Chosen from
 * permissions, never role names: the first rule the user matches wins.
 */
export type HomeKind = 'executive' | 'admin' | 'finance' | 'hr' | 'pm' | 'field' | 'staff';

const HOME_RULES: ReadonlyArray<readonly [HomeKind, PermissionCode]> = [
  ['executive', 'view_executive_dashboard'],
  ['admin', 'manage_users'],
  ['finance', 'view_financial_reports'],
  ['hr', 'manage_employees'],
  ['pm', 'manage_project'],
  ['field', 'view_own_job_list'],
];

export function homeKindFor(map: PermissionMap): HomeKind {
  for (const [kind, code] of HOME_RULES) if (can(map, code)) return kind;
  return 'staff';
}
