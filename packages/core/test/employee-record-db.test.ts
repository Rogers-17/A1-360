/**
 * The fuller staff record (P3 part A) against a real MySQL database: who
 * sees personal details, HR notes, pay and documents, and what the audit
 * log may hold. Runs only when TEST_DATABASE_URL names a `_test` database.
 * Placeholder names only.
 */
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrisma, poolConfigFromUrl, type PrismaClient } from '../src/db';
import { employeeContract, employeePay } from '../src/people';
import {
  addDocument,
  documentFile,
  getEmployee,
  getEmployeePay,
  getOwnProfile,
  getOwnStaffCard,
  getStaffCard,
  listDocuments,
  permissionMapOf,
  removeDocument,
  reissueStaffCard,
  updateEmployeeContract,
  updateEmployeePay,
  type PeopleActor,
} from '../src/services';
import { seedPermissionsAndRoles } from '../src/seed/roles';

const url = process.env.TEST_DATABASE_URL;
const here = path.dirname(fileURLToPath(import.meta.url));
const PDF = Buffer.from('%PDF-1.4\n% test document\n');
const NOT_A_PDF = Buffer.from('MZ this is not a document');

describe.skipIf(!url)('the staff record in the database', () => {
  let db: PrismaClient;
  let seq = 0;
  let dir = '';

  const roleId = async (key: string) => (await db.role.findFirstOrThrow({ where: { key }, select: { id: true } })).id;

  async function person(name: string, roleKeys: string[], options: { supervisorId?: number } = {}) {
    seq += 1;
    const id = `record-test-${seq}`;
    await db.user.create({ data: { id, name, email: `r${seq}@record.test` } });
    await db.userProfile.create({ data: { userId: id, isActive: true, mustChangePassword: false } });
    for (const key of roleKeys) await db.userRole.create({ data: { userId: id, roleId: await roleId(key) } });
    const employee = await db.employee.create({
      data: { userId: id, staffId: `REC-${seq}`, supervisorId: options.supervisorId ?? null, startDate: new Date('2026-01-05T00:00:00Z') },
    });
    return { id, employeeId: employee.id };
  }

  const actorFor = async (userId: string): Promise<PeopleActor> => ({ userId, permissions: await permissionMapOf(db, userId) });

  async function roleWith(name: string, grants: [string, 'all' | 'team'][]) {
    const role = await db.role.create({ data: { name } });
    for (const [code, scope] of grants) {
      const permission = await db.permission.findUniqueOrThrow({ where: { code }, select: { id: true } });
      await db.rolePermission.create({ data: { roleId: role.id, permissionId: permission.id, scope } });
    }
    return role.id;
  }

  const setSalarySwitch = (value: 'on' | 'off') =>
    db.policySetting.upsert({ where: { key: 'hr_salary_fields_enabled' }, create: { key: 'hr_salary_fields_enabled', value }, update: { value } });

  const contract = (input: Record<string, unknown>) =>
    employeeContract.parse({ contractType: 'permanent', ...input });

  beforeAll(async () => {
    const database = poolConfigFromUrl(url!).database ?? '';
    if (!database.endsWith('_test')) throw new Error('TEST_DATABASE_URL must name a database ending in _test.');
    execSync('npx prisma migrate deploy', { cwd: path.resolve(here, '..'), env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
    db = createPrisma(url!);
    await seedPermissionsAndRoles(db);
    dir = await mkdtemp(path.join(os.tmpdir(), 'a1360-docs-'));
  }, 120_000);

  beforeEach(async () => {
    await db.auditEntry.deleteMany({});
    await db.employee.updateMany({ data: { supervisorId: null } });
    await db.employee.deleteMany({});
    await db.user.deleteMany({});
    await db.role.deleteMany({ where: { key: null } });
    await setSalarySwitch('off');
  });

  afterAll(async () => {
    await db.policySetting.deleteMany({ where: { key: 'hr_salary_fields_enabled' } });
    await rm(dir, { recursive: true, force: true });
    await db.$disconnect();
  });

  it('shows personal details and HR notes to HR only, and contract terms to whoever may see the record', async () => {
    const boss = await person('[Supervisor 1]', ['supervisor']);
    const worker = await person('[Technician 1]', ['technician'], { supervisorId: boss.employeeId });
    const hr = await person('[HR 1]', ['hr']);
    await db.userRole.create({ data: { userId: boss.id, roleId: await roleWith('Team viewer', [['view_employees', 'team']]) } });
    await db.personalProfile.create({ data: { userId: worker.id, gender: 'female', fatherName: '[Father 1]', permanentAddress: '[Town 1]' } });
    await updateEmployeeContract(db, await actorFor(hr.id), worker.employeeId, contract({ workLocation: 'Head office', hrNotes: 'Private note' }));

    const asHr = await getEmployee(db, await actorFor(hr.id), worker.employeeId);
    expect(asHr.personal).toMatchObject({ gender: 'female', fatherName: '[Father 1]', permanentAddress: '[Town 1]' });
    expect(asHr.hrNotes).toBe('Private note');
    expect(asHr.canManagePay).toBe(true);

    const asBoss = await getEmployee(db, await actorFor(boss.id), worker.employeeId);
    expect(asBoss.contract.workLocation).toBe('Head office');
    expect(asBoss.personal).toBeNull();
    expect(asBoss.hrNotes).toBeNull();
    expect(asBoss.canManagePay).toBe(false);

    const own = await getOwnProfile(db, worker.id);
    expect(own.details).toMatchObject({ gender: 'female', permanentAddress: '[Town 1]' });
    expect(own.employee?.workLocation).toBe('Head office');
  });

  it('checks contract dates and never writes HR notes into the audit log', async () => {
    const hr = await person('[HR 1]', ['hr']);
    const worker = await person('[Technician 1]', ['technician']);
    const actor = await actorFor(hr.id);

    await expect(updateEmployeeContract(db, actor, worker.employeeId, contract({ contractType: 'fixed_term' }))).rejects.toMatchObject({
      status: 400,
      fields: { contractEndsOn: expect.stringContaining('end date') },
    });
    await expect(
      updateEmployeeContract(db, actor, worker.employeeId, contract({ contractType: 'fixed_term', contractEndsOn: '2025-12-31' })),
    ).rejects.toMatchObject({ fields: { contractEndsOn: expect.stringContaining('before the start date') } });
    await expect(
      updateEmployeeContract(db, actor, worker.employeeId, contract({ contractEndsOn: '2027-03-31', probationEndsOn: '2027-06-30' })),
    ).rejects.toMatchObject({ fields: { probationEndsOn: expect.stringContaining('after the contract') } });

    await updateEmployeeContract(
      db,
      actor,
      worker.employeeId,
      contract({ contractType: 'fixed_term', contractEndsOn: '2027-05-31', hrNotes: 'Sensitive words here' }),
    );
    const entries = await db.auditEntry.findMany({ where: { action: 'employee.contract_updated' } });
    expect(entries).toHaveLength(1);
    expect(JSON.stringify(entries[0])).not.toContain('Sensitive words');
    expect(entries[0]!.details).toMatchObject({ after: { contractType: 'Fixed term', contractEndsOn: '2027-05-31', hrNotes: '(changed)' } });

    // Saving the same values again writes nothing.
    await updateEmployeeContract(db, actor, worker.employeeId, contract({ contractType: 'fixed_term', contractEndsOn: '2027-05-31', hrNotes: 'Sensitive words here' }));
    expect(await db.auditEntry.count({ where: { action: 'employee.contract_updated' } })).toBe(1);
  });

  it('keeps pay for HR with scope all, refuses salary while switched off, and audits field names only', async () => {
    const hr = await person('[HR 1]', ['hr']);
    const teamHr = await person('[HR 2]', []);
    await db.userRole.create({ data: { userId: teamHr.id, roleId: await roleWith('Team HR', [['manage_employees', 'team'], ['view_employees', 'team']]) } });
    const worker = await person('[Technician 1]', ['technician'], { supervisorId: teamHr.employeeId });
    const actor = await actorFor(hr.id);

    await expect(getEmployeePay(db, await actorFor(teamHr.id), worker.employeeId)).rejects.toMatchObject({ status: 404 });
    await expect(getEmployeePay(db, await actorFor(worker.id), worker.employeeId)).rejects.toMatchObject({ status: 404 });

    const bank = employeePay.parse({ bankName: '[Bank 1]', accountNumber: '0011223344', taxId: '[TIN 1]' });
    await expect(updateEmployeePay(db, actor, worker.employeeId, { ...bank, basicSalary: '850.00' })).rejects.toMatchObject({
      status: 400,
      fields: { basicSalary: expect.stringContaining('CEO') },
    });
    expect(await updateEmployeePay(db, actor, worker.employeeId, bank)).toEqual(['bankName', 'accountNumber', 'taxId']);
    expect((await getEmployeePay(db, actor, worker.employeeId)).salary).toBeNull();

    await setSalarySwitch('on');
    await updateEmployeePay(db, actor, worker.employeeId, { ...bank, payGrade: 'T2', basicSalary: '850.50', salaryCurrency: 'USD' });
    expect((await getEmployeePay(db, actor, worker.employeeId)).salary).toEqual({ payGrade: 'T2', basicSalary: '850.50', salaryCurrency: 'USD' });

    // Switched off again: the value is hidden, and a save keeps it rather than wiping it.
    await setSalarySwitch('off');
    await updateEmployeePay(db, actor, worker.employeeId, { ...bank, bankBranch: '[Branch 1]' });
    expect((await db.employeePay.findUniqueOrThrow({ where: { employeeId: worker.employeeId } })).basicSalary?.toFixed(2)).toBe('850.50');

    const audit = JSON.stringify(await db.auditEntry.findMany({ where: { action: 'employee.pay_updated' } }));
    expect(audit).not.toContain('850');
    expect(audit).not.toContain('0011223344');
    expect(audit).toContain('basicSalary');

    // The person sees their own bank and tax numbers, never the salary.
    const own = await getOwnProfile(db, worker.id);
    expect(own.pay).toMatchObject({ bankName: '[Bank 1]', accountNumber: '0011223344' });
    expect(JSON.stringify(own)).not.toContain('850');
  });

  it('stores documents by content, lets the person add a CV but not a contract, and hides contracts from the supervisor', async () => {
    const hr = await person('[HR 1]', ['hr']);
    const boss = await person('[Supervisor 1]', ['supervisor']);
    await db.userRole.create({ data: { userId: boss.id, roleId: await roleWith('Team viewer', [['view_employees', 'team']]) } });
    const worker = await person('[Technician 1]', ['technician'], { supervisorId: boss.employeeId });
    const stranger = await person('[Technician 2]', ['technician']);
    const hrActor = await actorFor(hr.id);
    const me = await actorFor(worker.id);

    await expect(addDocument(db, hrActor, worker.employeeId, { type: 'contract', title: 'Contract' }, NOT_A_PDF, dir)).rejects.toMatchObject({ status: 400 });
    await expect(
      addDocument(db, hrActor, worker.employeeId, { type: 'contract', title: 'Too big' }, Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)]), dir),
    ).rejects.toMatchObject({ status: 413 });
    const contractDoc = await addDocument(db, hrActor, worker.employeeId, { type: 'contract', title: 'Contract 2026' }, PDF, dir);
    const cv = await addDocument(db, me, worker.employeeId, { type: 'cv', title: 'My CV' }, PDF, dir);
    await expect(addDocument(db, me, worker.employeeId, { type: 'contract', title: 'Mine' }, PDF, dir)).rejects.toMatchObject({ status: 403 });

    expect((await listDocuments(db, me, worker.employeeId)).documents.map((d) => d.title).sort()).toEqual(['Contract 2026', 'My CV']);
    const bossView = await listDocuments(db, await actorFor(boss.id), worker.employeeId);
    expect(bossView.documents.map((d) => d.title)).toEqual(['My CV']);
    expect(bossView.access.uploadable).toEqual([]);
    await expect(documentFile(db, await actorFor(boss.id), worker.employeeId, contractDoc.id)).rejects.toMatchObject({ status: 404 });
    await expect(listDocuments(db, await actorFor(stranger.id), worker.employeeId)).rejects.toMatchObject({ status: 404 });

    const file = await documentFile(db, me, worker.employeeId, cv.id);
    expect(file.key).toMatch(/^documents\/[0-9a-f-]{36}\.pdf$/);
    expect(existsSync(path.join(dir, file.key))).toBe(true);

    await expect(removeDocument(db, me, worker.employeeId, cv.id, dir)).rejects.toMatchObject({ status: 403 });
    await removeDocument(db, hrActor, worker.employeeId, cv.id, dir);
    expect(existsSync(path.join(dir, file.key))).toBe(false);
    expect(await readdir(path.join(dir, 'documents'))).toHaveLength(1);
    expect(await db.auditEntry.count({ where: { action: 'employee.document_removed' } })).toBe(1);
  });

  it('shows each person their own staff card, HR anyone’s, and stops old cards after a reissue', async () => {
    const SECRET = 'unit-test-secret-0123456789abcdef0123';
    const hr = await person('[HR 1]', ['hr']);
    const tech = await person('[Technician 1]', ['employee']);
    const other = await person('[Technician 2]', ['employee']);
    const techActor = await actorFor(tech.id);
    const hrActor = await actorFor(hr.id);

    const own = await getOwnStaffCard(db, techActor, SECRET);
    expect(own).toMatchObject({ employeeId: tech.employeeId, version: 1, canManage: false });
    expect(own?.svg).toContain('<svg');
    expect((await getStaffCard(db, techActor, tech.employeeId, SECRET)).staffId).toBe(own?.staffId);
    await expect(getStaffCard(db, techActor, other.employeeId, SECRET)).rejects.toMatchObject({ status: 404 });
    await expect(reissueStaffCard(db, techActor, tech.employeeId, 'Lost it')).rejects.toMatchObject({ status: 404 });
    expect((await getStaffCard(db, hrActor, tech.employeeId, SECRET)).canManage).toBe(true);

    expect(await reissueStaffCard(db, hrActor, tech.employeeId, 'Card lost on site')).toEqual({ version: 2 });
    const entry = await db.auditEntry.findFirstOrThrow({ where: { action: 'employee.staff_card_reissued' } });
    expect(entry).toMatchObject({ actorId: hr.id, targetId: String(tech.employeeId) });
    expect(entry.details).toMatchObject({ before: { qrVersion: 1 }, after: { qrVersion: 2 }, reason: 'Card lost on site' });
    const card = await getStaffCard(db, hrActor, tech.employeeId, SECRET);
    expect(card.version).toBe(2);

    await db.employee.update({ where: { id: other.employeeId }, data: { isActive: false } });
    expect((await getStaffCard(db, hrActor, other.employeeId, SECRET)).svg).toBeNull();
    await expect(reissueStaffCard(db, hrActor, other.employeeId, 'Left')).rejects.toMatchObject({ status: 409 });
  });
});
