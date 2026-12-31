import { describe, expect, it } from 'vitest';
import {
  buildPermissionMap,
  can,
  canForAll,
  homeKindFor,
  navigationFor,
  PERMISSIONS,
  ROLE_FLOORS,
  ROLE_GRANTS,
  scopesFor,
  SYSTEM_ROLE_NAMES,
  type PermissionCode,
  type Scope,
} from '../src/auth';

const mapForRoles = (...roles: string[]) =>
  buildPermissionMap(roles.flatMap((r) => (ROLE_GRANTS[r] ?? []).map(([code, scope]) => ({ code, scope }))));

describe('registry (copied from Palm Nova)', () => {
  it('has 51 unique permission codes', () => {
    expect(PERMISSIONS).toHaveLength(51);
    expect(new Set(PERMISSIONS.map((p) => p.code)).size).toBe(51);
  });

  it('has the 9 system roles', () => {
    expect([...SYSTEM_ROLE_NAMES].sort()).toEqual(
      ['Admin', 'Employee', 'Executive', 'Finance', 'HR', 'Project Manager', 'Receptionist', 'Supervisor', 'Technician'].sort(),
    );
  });

  it('only grants known codes', () => {
    const codes = new Set<string>(PERMISSIONS.map((p) => p.code));
    for (const grants of [...Object.values(ROLE_GRANTS), ...Object.values(ROLE_FLOORS)]) {
      for (const [code] of grants) expect(codes.has(code)).toBe(true);
    }
  });

  it('gives every role the leave floor, and Employee and Technician the same field floor', () => {
    for (const name of SYSTEM_ROLE_NAMES) {
      expect(ROLE_FLOORS[name]?.some(([code]) => code === 'request_leave')).toBe(true);
    }
    expect(ROLE_FLOORS.Employee).toEqual(ROLE_FLOORS.Technician);
  });

  it('keeps each role floor inside its own grants', () => {
    for (const name of SYSTEM_ROLE_NAMES) {
      const grants = new Set((ROLE_GRANTS[name] ?? []).map(([c, s]) => `${c}:${s}`));
      for (const [code, scope] of ROLE_FLOORS[name] ?? []) expect(grants.has(`${code}:${scope}`)).toBe(true);
    }
  });
});

describe('permission map', () => {
  it('merges scopes from several roles', () => {
    const map = buildPermissionMap([
      { code: 'correct_attendance', scope: 'team' },
      { code: 'correct_attendance', scope: 'all' },
      { code: 'correct_attendance', scope: 'team' },
    ]);
    expect(scopesFor(map, 'correct_attendance')).toEqual<Scope[]>(['all', 'team']);
    expect(canForAll(map, 'correct_attendance')).toBe(true);
  });

  it('ignores unknown codes', () => {
    const map = buildPermissionMap([{ code: 'not_a_code', scope: 'all' }]);
    expect(Object.keys(map)).toHaveLength(0);
  });

  it('Employee cannot see the audit log; Admin can', () => {
    expect(can(mapForRoles('Employee'), 'view_audit_log')).toBe(false);
    expect(can(mapForRoles('Admin'), 'view_audit_log')).toBe(true);
  });

  it('Employee sees projects only for their own projects', () => {
    expect(scopesFor(mapForRoles('Employee'), 'view_projects')).toEqual(['projects']);
  });
});

describe('navigation', () => {
  it('hides modules the user holds nothing in, and links not built yet', () => {
    const employee = navigationFor(mapForRoles('Employee'));
    expect(employee.map((m) => m.key)).toEqual(['dashboard', 'hr']);
    expect(employee.find((m) => m.key === 'hr')?.links).toEqual([{ href: '/attendance', label: 'My attendance' }]);
    const admin = navigationFor(mapForRoles('Admin'));
    expect(admin.map((m) => m.key)).toEqual(['dashboard', 'hr', 'settings']);
    expect(admin.find((m) => m.key === 'hr')?.links).toEqual([
      { href: '/hr/employees', label: 'Employees' },
      { href: '/hr/departments', label: 'Departments' },
      { href: '/hr/attendance', label: 'Attendance' },
      { href: '/hr/check-in-codes', label: 'Check-in codes' },
      { href: '/attendance', label: 'My attendance' },
    ]);
    expect(admin.find((m) => m.key === 'settings')?.links).toEqual([
      { href: '/settings/users', label: 'Users' },
      { href: '/settings/roles', label: 'Roles' },
      { href: '/settings/company', label: 'Company' },
      { href: '/settings/policy', label: 'Policy' },
      { href: '/settings/service-types', label: 'Service types' },
      { href: '/settings/status-lists', label: 'Status lists' },
      { href: '/settings/numbering', label: 'Numbering' },
      { href: '/settings/audit', label: 'Audit log' },
    ]);
  });

  it('links a module to the first target the user holds', () => {
    const modules = [
      {
        key: 'x',
        label: 'X',
        icon: 'x',
        targets: [
          { code: 'manage_users' as PermissionCode, href: '/a', label: 'A', built: true },
          { code: 'view_dashboard' as PermissionCode, href: '/b', label: 'B', built: true },
        ],
      },
    ];
    const nav = navigationFor(buildPermissionMap([{ code: 'view_dashboard', scope: 'all' }]), modules);
    expect(nav[0]?.href).toBe('/b');
  });
});

describe('home per role', () => {
  it.each([
    ['Executive', 'executive'],
    ['Admin', 'executive'],
    ['Finance', 'finance'],
    ['HR', 'hr'],
    ['Project Manager', 'pm'],
    ['Technician', 'field'],
    ['Employee', 'field'],
  ])('%s → %s', (role, home) => {
    // Admin holds the executive view in Palm Nova's grants, so lands there.
    const map = mapForRoles(role);
    if (role === 'Admin' && !can(map, 'view_executive_dashboard')) {
      expect(homeKindFor(map)).toBe('admin');
      return;
    }
    expect(homeKindFor(map)).toBe(home);
  });

  it('falls back to staff with no matching permission', () => {
    expect(homeKindFor({})).toBe('staff');
  });
});
