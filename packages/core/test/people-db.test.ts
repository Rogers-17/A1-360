/**
 * Users, roles, employees and profiles (P2) against a real MySQL database.
 * Runs only when TEST_DATABASE_URL names a database ending in `_test`: the
 * tests empty its people tables. Placeholder names only.
 */
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrisma, poolConfigFromUrl, type PrismaClient } from '../src/db';
import { accountCreate, employeeFields, profileInput, roleInput } from '../src/people';
import {
  createAccount,
  createDepartment,
  deactivateUser,
  endEmployment,
  getEmployee,
  getOwnActivity,
  issueTemporaryPassword,
  LAST_ADMIN,
  listEmployees,
  permissionMapOf,
  photoFile,
  reactivateUser,
  recordFailedSignIn,
  setOwnPhoto,
  updateAccount,
  updateEmployee,
  updateOwnProfile,
  updateRole,
  type PeopleActor,
} from '../src/services';
import { seedPermissionsAndRoles } from '../src/seed/roles';

const url = process.env.TEST_DATABASE_URL;
const here = path.dirname(fileURLToPath(import.meta.url));
const NOW = new Date('2026-12-30T09:00:00Z');

describe.skipIf(!url)('people in the database', () => {
  let db: PrismaClient;
  let seq = 0;

  const roleId = async (key: string) => (await db.role.findFirstOrThrow({ where: { key }, select: { id: true } })).id;

  /** An active account holding the given roles (by key), made directly, as the seed would. */
  async function person(name: string, roleKeys: string[], options: { staffId?: string; supervisorId?: number } = {}) {
    seq += 1;
    const id = `people-test-${seq}`;
    await db.user.create({ data: { id, name, email: `p${seq}@people.test` } });
    await db.userProfile.create({ data: { userId: id, isActive: true, mustChangePassword: false } });
    for (const key of roleKeys) await db.userRole.create({ data: { userId: id, roleId: await roleId(key) } });
    const employee = options.staffId
      ? await db.employee.create({ data: { userId: id, staffId: options.staffId, supervisorId: options.supervisorId ?? null } })
      : null;
    return { id, email: `p${seq}@people.test`, employeeId: employee?.id ?? 0 };
  }

  const actorFor = async (userId: string): Promise<PeopleActor> => ({ userId, permissions: await permissionMapOf(db, userId) });

  /** A role made for one test, holding exactly these grants. */
  async function roleWith(name: string, grants: [string, 'all' | 'team' | 'projects'][]) {
    const role = await db.role.create({ data: { name } });
    for (const [code, scope] of grants) {
      const permission = await db.permission.findUniqueOrThrow({ where: { code }, select: { id: true } });
      await db.rolePermission.create({ data: { roleId: role.id, permissionId: permission.id, scope } });
    }
    return role.id;
  }

  beforeAll(async () => {
    const database = poolConfigFromUrl(url!).database ?? '';
    if (!database.endsWith('_test')) throw new Error('TEST_DATABASE_URL must name a database ending in _test.');
    execSync('npx prisma migrate deploy', { cwd: path.resolve(here, '..'), env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
    db = createPrisma(url!);
    await seedPermissionsAndRoles(db);
  }, 120_000);

  beforeEach(async () => {
    await db.auditEntry.deleteMany({});
    await db.employee.deleteMany({});
    await db.department.deleteMany({});
    // Staff IDs come from the staff number sequence (Settings → Numbering), starting again for each test.
    await db.numberSequence.upsert({
      where: { key: 'staff' },
      create: { key: 'staff', label: 'Staff ID', prefix: 'A1', digits: 3 },
      update: { prefix: 'A1', digits: 3, includeYear: false, resetsYearly: false, lastNumber: 0 },
    });
    await db.user.deleteMany({});
    await db.role.deleteMany({ where: { key: null } });
    await db.role.update({ where: { key: 'admin' }, data: { name: 'Admin' } });
  });

  afterAll(async () => {
    await db?.$disconnect();
  });

  describe('roles seed', () => {
    it('adds nothing the second time, and finds Admin by key after a rename', async () => {
      const before = await db.role.count();
      await seedPermissionsAndRoles(db);
      expect(await db.role.count()).toBe(before);

      await db.role.update({ where: { key: 'admin' }, data: { name: 'Administrators' } });
      await seedPermissionsAndRoles(db);
      expect(await db.role.count()).toBe(before);
      expect(await db.role.count({ where: { name: 'Admin' } })).toBe(0);
    });
  });

  describe('administrator guards', () => {
    it('keeps the last administrator: no self-demotion, no removing the permission', async () => {
      const admin = await person('[Admin 1]', ['admin']);
      const actor = await actorFor(admin.id);
      const employeeRole = await roleId('employee');

      await expect(
        updateAccount(db, actor, admin.id, { name: '[Admin 1]', email: admin.email, roleIds: [employeeRole] }),
      ).rejects.toMatchObject({ message: LAST_ADMIN });
      await expect(deactivateUser(db, actor, admin.id, 'Testing self')).rejects.toMatchObject({ status: 409 });

      const adminRole = await db.role.findUniqueOrThrow({ where: { key: 'admin' }, select: { id: true } });
      await expect(
        updateRole(db, actor, adminRole.id, roleInput.parse({ name: 'Admin', grants: [{ code: 'view_dashboard', scope: 'all' }] })),
      ).rejects.toMatchObject({ fields: { grants: 'The Admin role cannot have its role-management permission removed.' } });
      expect(await db.userRole.count({ where: { userId: admin.id } })).toBe(1);
    });

    it('stops one administrator closing, resetting or demoting another', async () => {
      const a = await person('[Admin 1]', ['admin']);
      const b = await person('[Admin 2]', ['admin']);
      const actor = await actorFor(a.id);
      const peer = expect.stringContaining("an administrator's account cannot be");

      await expect(deactivateUser(db, actor, b.id, 'Testing peers')).rejects.toMatchObject({ message: peer });
      await expect(issueTemporaryPassword(db, actor, b.id, 'Testing peers')).rejects.toMatchObject({ message: peer });
      await expect(
        updateAccount(db, actor, b.id, { name: '[Admin 2]', email: b.email, roleIds: [await roleId('employee')] }),
      ).rejects.toMatchObject({ message: peer });

      // Giving up the role yourself is fine while another administrator remains.
      await updateAccount(db, await actorFor(b.id), b.id, { name: '[Admin 2]', email: b.email, roleIds: [await roleId('employee')] });
      expect((await permissionMapOf(db, b.id)).manage_roles).toBeUndefined();
    });

    it('refuses to take role management from the last administrator through another role', async () => {
      const bossRole = await roleWith('T Boss', [['manage_roles', 'all'], ['manage_users', 'all']]);
      const boss = await person('[Boss 1]', []);
      await db.userRole.create({ data: { userId: boss.id, roleId: bossRole } });
      await expect(
        updateRole(db, await actorFor(boss.id), bossRole, roleInput.parse({ name: 'T Boss', grants: [{ code: 'manage_users', scope: 'all' }] })),
      ).rejects.toMatchObject({ message: LAST_ADMIN });
    });
  });

  describe('opening accounts', () => {
    it('saves account, role, profile and staff record together, with the password only in the answer', async () => {
      const hr = await person('[HR 1]', ['hr']);
      const created = await createAccount(
        db,
        await actorFor(hr.id),
        accountCreate.parse({
          name: '[Technician 3]',
          email: 'tech3@people.test',
          roleIds: [await roleId('technician')],
          employee: { jobTitle: 'Technician', startDate: '2026-12-01' },
        }),
      );
      expect(created.temporaryPassword).toHaveLength(12);
      const user = await db.user.findUniqueOrThrow({
        where: { id: created.userId },
        select: { profile: true, roles: true, employee: true, accounts: { select: { providerId: true, password: true } } },
      });
      expect(user.profile).toMatchObject({ isActive: true, mustChangePassword: true });
      expect(user.roles).toHaveLength(1);
      expect(user.employee).toMatchObject({ staffId: 'A1-001', isActive: true });
      expect(created.staffId).toBe('A1-001');
      expect(user.accounts[0]?.providerId).toBe('credential');
      expect(user.accounts[0]?.password).not.toContain(created.temporaryPassword);

      const audits = await db.auditEntry.findMany({ where: { targetId: { in: [created.userId, String(user.employee!.id)] } } });
      expect(audits.map((a) => a.action).sort()).toEqual(['employee.onboarded', 'role.granted', 'user.created']);
      expect(JSON.stringify(audits)).not.toContain(created.temporaryPassword);
    });

    it('lets HR give only roles it could hold, and saves nothing when it may not', async () => {
      const hr = await person('[HR 1]', ['hr']);
      const users = await db.user.count();
      await expect(
        createAccount(
          db,
          await actorFor(hr.id),
          accountCreate.parse({ name: '[Someone]', email: 'someone@people.test', roleIds: [await roleId('admin')], employee: {} }),
        ),
      ).rejects.toMatchObject({ fields: { roleIds: expect.stringContaining("cannot assign 'Admin'") } });
      expect(await db.user.count()).toBe(users);
      expect(await db.employee.count({ where: { staffId: { startsWith: 'A1-' } } })).toBe(0);
    });

    it('gives staff IDs in order, skipping any typed by hand, and never the same one twice', async () => {
      const hr = await person('[HR 1]', ['hr'], { staffId: 'A1-001' });
      await person('[Old 1]', ['employee'], { staffId: 'A1-002' });
      const actor = await actorFor(hr.id);
      const employeeRole = await roleId('employee');
      const open = (n: number) =>
        createAccount(db, actor, accountCreate.parse({ name: `[Someone ${n}]`, email: `someone${n}@people.test`, roleIds: [employeeRole], employee: { staffId: 'X-9' } }));
      const made = await Promise.all([open(1), open(2), open(3)]);
      expect(made.map((m) => m.staffId).sort()).toEqual(['A1-003', 'A1-004', 'A1-005']);
      // A staff ID sent by the form is ignored: the server gives it.
      expect(await db.employee.count({ where: { staffId: 'X-9' } })).toBe(0);
    });
  });

  describe('temporary passwords', () => {
    it('signs the person out, clears the lock and makes them choose a password', async () => {
      const admin = await person('[Admin 1]', ['admin']);
      const tech = await person('[Technician 1]', ['technician']);
      await db.userProfile.update({ where: { userId: tech.id }, data: { failedSignIns: 4, lockedUntil: new Date(NOW.getTime() + 600_000) } });
      await db.session.create({ data: { id: 's-tech', userId: tech.id, token: 'tok-tech', expiresAt: new Date(NOW.getTime() + 3_600_000) } });

      const password = await issueTemporaryPassword(db, await actorFor(admin.id), tech.id, 'Forgot password');
      expect(password).toHaveLength(12);
      expect(await db.session.count({ where: { userId: tech.id } })).toBe(0);
      expect(await db.userProfile.findUnique({ where: { userId: tech.id } })).toMatchObject({ failedSignIns: 0, lockedUntil: null, mustChangePassword: true });
      const entry = await db.auditEntry.findFirstOrThrow({ where: { action: 'user.temporary_password_issued' } });
      expect(JSON.stringify(entry)).not.toContain(password);
    });

    it('is refused for yourself and for an account holding more than you', async () => {
      const hr = await person('[HR 1]', ['hr']);
      const finance = await person('[Finance 1]', ['finance']);
      const actor = await actorFor(hr.id);
      await expect(issueTemporaryPassword(db, actor, hr.id, 'Testing')).rejects.toMatchObject({ status: 409 });
      // Only someone holding every grant of the account may reset it.
      await expect(issueTemporaryPassword(db, actor, finance.id, 'Testing')).rejects.toMatchObject({
        message: expect.stringContaining('holds permissions you do not hold yourself'),
      });
    });

    it('reactivating gives a new temporary password', async () => {
      const admin = await person('[Admin 1]', ['admin']);
      const tech = await person('[Technician 1]', ['technician']);
      const actor = await actorFor(admin.id);
      await deactivateUser(db, actor, tech.id, 'Testing');
      expect((await db.userProfile.findUniqueOrThrow({ where: { userId: tech.id } })).isActive).toBe(false);
      expect(await reactivateUser(db, actor, tech.id, 'Back again')).toHaveLength(12);
      expect(await db.userProfile.findUniqueOrThrow({ where: { userId: tech.id } })).toMatchObject({ isActive: true, mustChangePassword: true });
    });
  });

  describe('staff register', () => {
    it('ending employment closes the account in the same step', async () => {
      const hr = await person('[HR 1]', ['hr'], { staffId: 'HR-1' });
      const tech = await person('[Technician 1]', ['technician'], { staffId: 'T-1' });
      await db.session.create({ data: { id: 's-t1', userId: tech.id, token: 'tok-t1', expiresAt: new Date(NOW.getTime() + 3_600_000) } });
      const actor = await actorFor(hr.id);

      await endEmployment(db, actor, tech.employeeId, 'Contract ended', NOW);
      expect(await db.employee.findUniqueOrThrow({ where: { id: tech.employeeId } })).toMatchObject({ isActive: false, endReason: 'Contract ended' });
      expect((await db.userProfile.findUniqueOrThrow({ where: { userId: tech.id } })).isActive).toBe(false);
      expect(await db.session.count({ where: { userId: tech.id } })).toBe(0);

      await expect(endEmployment(db, actor, tech.employeeId, 'Again', NOW)).rejects.toMatchObject({ status: 409 });
      await expect(endEmployment(db, actor, hr.employeeId, 'Leaving', NOW)).rejects.toMatchObject({ message: 'You can’t end your own employment.' });
    });

    it('refuses a reporting line that loops', async () => {
      const hr = await person('[HR 1]', ['hr']);
      const lead = await person('[Lead 1]', ['employee'], { staffId: 'L-1' });
      const tech = await person('[Technician 1]', ['employee'], { staffId: 'T-1', supervisorId: lead.employeeId });
      await expect(
        updateEmployee(db, await actorFor(hr.id), lead.employeeId, employeeFields.parse({ staffId: 'L-1', supervisorId: tech.employeeId })),
      ).rejects.toMatchObject({ fields: { supervisorId: expect.stringContaining('loop') } });
    });

    it('shows a team-scoped supervisor only their own reports, and 404 for anyone else', async () => {
      const leadRole = await roleWith('T Lead', [['view_employees', 'team']]);
      const lead = await person('[Lead 1]', [], { staffId: 'L-1' });
      await db.userRole.create({ data: { userId: lead.id, roleId: leadRole } });
      const mine = await person('[Technician 1]', ['employee'], { staffId: 'T-1', supervisorId: lead.employeeId });
      const other = await person('[Technician 2]', ['employee'], { staffId: 'T-2' });
      const actor = await actorFor(lead.id);

      const list = await listEmployees(db, actor, { q: '', status: 'active', sort: 'name', page: 1, pageSize: 25 });
      expect(list.rows.map((r) => r.staffId)).toEqual(['T-1']);
      // The counts stay inside the scope too.
      expect(list.facets?.totals).toEqual({ active: 1, left: 0 });
      expect((await getEmployee(db, actor, mine.employeeId)).staffId).toBe('T-1');
      await expect(getEmployee(db, actor, other.employeeId)).rejects.toMatchObject({ status: 404 });
      await expect(getEmployee(db, actor, lead.employeeId)).rejects.toMatchObject({ status: 404 });
    });

    it('sorts the list, shows leavers on their own, and counts people by department', async () => {
      const hr = await person('[HR 1]', ['hr']);
      const actor = await actorFor(hr.id);
      const field = await createDepartment(db, actor, { name: 'Field' });
      const stores = await createDepartment(db, actor, { name: 'Stores' });
      const a = await person('[Technician A]', ['employee'], { staffId: 'T-A' });
      const b = await person('[Technician B]', ['employee'], { staffId: 'T-B' });
      const c = await person('[Storekeeper C]', ['employee'], { staffId: 'S-C' });
      await db.employee.update({ where: { id: a.employeeId }, data: { departmentId: field.id, contractType: 'probation' } });
      await db.employee.update({ where: { id: b.employeeId }, data: { departmentId: field.id } });
      await db.employee.update({ where: { id: c.employeeId }, data: { departmentId: stores.id } });
      await endEmployment(db, actor, b.employeeId, 'Contract ended', NOW);
      const query = { q: '', status: 'active' as const, sort: 'name' as const, page: 1, pageSize: 25 };

      const active = await listEmployees(db, actor, query, NOW);
      expect(active.rows.map((r) => [r.staffId, r.status])).toEqual([
        ['S-C', 'active'],
        ['T-A', 'probation'],
      ]);
      expect(active.facets?.departments).toEqual([
        { id: field.id, name: 'Field', count: 1 },
        { id: stores.id, name: 'Stores', count: 1 },
      ]);
      expect((await listEmployees(db, actor, { ...query, sort: '-department' }, NOW)).rows.map((r) => r.staffId)).toEqual(['S-C', 'T-A']);

      const left = await listEmployees(db, actor, { ...query, status: 'left' }, NOW);
      expect(left.rows.map((r) => [r.staffId, r.status])).toEqual([['T-B', 'left']]);
      expect(left.facets).toEqual({ totals: { active: 2, left: 1 }, departments: [{ id: field.id, name: 'Field', count: 1 }] });
      // Later pages skip the counts.
      expect((await listEmployees(db, actor, { ...query, page: 2 }, NOW)).facets).toBeNull();
    });

    it('refuses a second spelling of a department', async () => {
      const hr = await person('[HR 1]', ['hr']);
      const actor = await actorFor(hr.id);
      await createDepartment(db, actor, { name: 'Field Operations' });
      await expect(createDepartment(db, actor, { name: 'field operations' })).rejects.toMatchObject({
        fields: { name: expect.stringContaining('already a department with that name') },
      });
    });
  });

  describe('sign-in lockout', () => {
    it('locks once under 20 parallel wrong passwords', async () => {
      const tech = await person('[Technician 1]', ['technician']);
      const results = await Promise.all(Array.from({ length: 20 }, () => recordFailedSignIn(db, tech.id, NOW)));
      expect(results.filter(Boolean).length).toBeGreaterThanOrEqual(1);
      const profile = await db.userProfile.findUniqueOrThrow({ where: { userId: tech.id } });
      expect(profile.lockedUntil).not.toBeNull();
      expect(profile.failedSignIns).toBeLessThan(5);
    });
  });

  describe('own profile', () => {
    it('records which fields changed, never their values, and writes nothing when nothing changed', async () => {
      const me = await person('[Technician 1]', ['technician']);
      const actor = await actorFor(me.id);
      const input = profileInput.parse({ personalPhone: '+231 770 000 000', emergencyName: '[Contact 1]', emergencyPhone: '0770000001' });

      expect((await updateOwnProfile(db, actor, input, '2026-12-30')).sort()).toEqual(['emergencyName', 'emergencyPhone', 'personalPhone']);
      const entry = await db.auditEntry.findFirstOrThrow({ where: { action: 'profile.updated' } });
      expect(JSON.stringify(entry)).not.toContain('770');
      expect(JSON.stringify(entry)).not.toContain('[Contact 1]');

      expect(await updateOwnProfile(db, actor, input, '2026-12-30')).toEqual([]);
      expect(await db.auditEntry.count({ where: { action: 'profile.updated' } })).toBe(1);
    });

    it('needs a number with an emergency contact', async () => {
      const me = await person('[Technician 1]', ['technician']);
      await expect(updateOwnProfile(db, await actorFor(me.id), profileInput.parse({ emergencyName: '[Contact 1]' }), '2026-12-30')).rejects.toMatchObject({
        fields: { emergencyPhone: 'Add a number for [Contact 1].' },
      });
    });

    it('shows each person only their own activity', async () => {
      const a = await person('[Technician 1]', ['technician']);
      const b = await person('[Technician 2]', ['technician']);
      await updateOwnProfile(db, await actorFor(a.id), profileInput.parse({ bio: 'Hello' }), '2026-12-30');
      await updateOwnProfile(db, await actorFor(b.id), profileInput.parse({ bio: 'Hi' }), '2026-12-30');
      const mine = await getOwnActivity(db, a.id, 1, 25);
      expect(mine.total).toBe(1);
      expect(mine.rows[0]).toMatchObject({ action: 'profile.updated', byMe: true });
    });

    it('stores a photo outside the app and replaces the old file', async () => {
      const me = await person('[Technician 1]', ['technician']);
      const actor = await actorFor(me.id);
      const dir = await mkdtemp(path.join(os.tmpdir(), 'a1360-photos-'));
      try {
        const png = await sharp({ create: { width: 600, height: 800, channels: 3, background: '#140f39' } }).png().toBuffer();
        await setOwnPhoto(db, actor, png, dir);
        const first = await photoFile(db, me.id, dir);
        expect(first && existsSync(first.file)).toBe(true);
        expect((await sharp(first!.file).metadata()).width).toBe(400);

        await setOwnPhoto(db, actor, png, dir);
        const second = await photoFile(db, me.id, dir);
        expect(second!.file).not.toBe(first!.file);
        expect(existsSync(first!.file)).toBe(false);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    });
  });
});
