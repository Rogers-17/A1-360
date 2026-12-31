import { describe, expect, it } from 'vitest';
import {
  buildPermissionMap,
  can,
  canForAll,
  homeKindFor,
  isNavCurrent,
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
    const labels = (nav: ReturnType<typeof navigationFor>, key: string) => nav.find((m) => m.key === key)?.links.map((l) => [l.href, l.label]);
    const employee = navigationFor(mapForRoles('Employee'));
    expect(employee.map((m) => m.key)).toEqual(['overview', 'hr']);
    expect(labels(employee, 'hr')).toEqual([
      ['/check-in', 'Check in'],
      ['/attendance', 'My attendance'],
    ]);
    const admin = navigationFor(mapForRoles('Admin'));
    expect(admin.map((m) => [m.key, m.label])).toEqual([
      ['overview', 'Overview'],
      ['hr', 'Human Resources'],
      ['settings', 'Settings'],
    ]);
    expect(labels(admin, 'hr')).toEqual([
      ['/hr/employees', 'Employees'],
      ['/hr/attendance', 'Attendance'],
      ['/hr/check-in-codes', 'Check-in codes'],
      ['/check-in', 'Check in'],
      ['/attendance', 'My attendance'],
      ['/hr/departments', 'Departments'],
    ]);
    expect(labels(admin, 'settings')).toEqual([
      ['/settings/users', 'Users and roles'],
      ['/settings/company', 'Company settings'],
      ['/settings/numbering', 'Numbering'],
      ['/settings/audit', 'Audit log'],
      ['/settings/policy', 'Policy'],
      ['/settings/service-types', 'Service types'],
      ['/settings/status-lists', 'Status lists'],
    ]);
  });

  it('falls back to an alternative page, and marks its sibling pages current', () => {
    const rolesOnly = navigationFor(buildPermissionMap([{ code: 'manage_roles', scope: 'all' }]));
    const link = rolesOnly.find((m) => m.key === 'settings')?.links[0];
    expect(link?.href).toBe('/settings/roles');
    expect(link && isNavCurrent('/settings/roles/3', link)).toBe(true);
    expect(link && isNavCurrent('/settings/users', link)).toBe(true);
    expect(isNavCurrent('/hr', { href: '/', match: [] })).toBe(false);
    expect(isNavCurrent('/', { href: '/', match: [] })).toBe(true);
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
