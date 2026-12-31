/**
 * Settings against a real MySQL database. Runs only when TEST_DATABASE_URL is
 * set, and only on a database whose name ends in `_test`: the tests empty the
 * settings tables. Migrations are applied first with `prisma migrate deploy`.
 */
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrisma, poolConfigFromUrl, type PrismaClient } from '../src/db';
import {
  addQuestion,
  createServiceType,
  createStatusOption,
  defaultStatusFor,
  getServiceType,
  moveQuestion,
  nextNumber,
  retireQuestion,
  updatePolicy,
  updateSequence,
  updateStatusOption,
  type Actor,
} from '../src/services';
import { seedSettings } from '../src/seed/settings';

const url = process.env.TEST_DATABASE_URL;
const here = path.dirname(fileURLToPath(import.meta.url));

describe.skipIf(!url)('settings in the database', () => {
  let db: PrismaClient;
  const actor: Actor = { userId: 'test-user-settings' };

  beforeAll(() => {
    const database = poolConfigFromUrl(url!).database ?? '';
    if (!database.endsWith('_test')) throw new Error('TEST_DATABASE_URL must name a database ending in _test.');
    // The database must exist already (Prisma would try to create it through
    // the `mysql` system database, which the app user cannot use).
    execSync('npx prisma migrate deploy', {
      cwd: path.resolve(here, '..'),
      env: { ...process.env, DATABASE_URL: url },
      stdio: 'pipe',
    });
    db = createPrisma(url!);
  }, 120_000);

  beforeEach(async () => {
    await db.auditEntry.deleteMany({});
    await db.assessmentQuestion.deleteMany({});
    await db.serviceType.deleteMany({});
    await db.statusOption.deleteMany({});
    await db.policySetting.deleteMany({});
    await db.numberSequence.deleteMany({});
    await db.companyDetail.deleteMany({});
    await db.user.upsert({
      where: { id: actor.userId },
      update: {},
      create: { id: actor.userId, name: '[Admin 1]', email: 'admin1@example.test' },
    });
  });

  afterAll(async () => {
    await db?.$disconnect();
  });

  it('talks to MySQL in the tables\' collation, so a LIKE search never mixes two', async () => {
    // Hostinger's server default for utf8mb4 differs from the tables' and broke the staff ID seed.
    const [row] = await db.$queryRaw<{ c: string }[]>`SELECT @@collation_connection AS c`;
    expect(row?.c).toBe('utf8mb4_unicode_ci');
    await expect(db.employee.findMany({ where: { staffId: { startsWith: 'A1-' } }, select: { staffId: true } })).resolves.toBeInstanceOf(Array);
  });

  it('seeds once, and a second run adds nothing', async () => {
    const first = await seedSettings(db);
    expect(first).toMatchObject({ company: true, statuses: 7, serviceTypes: 3, questions: 16, policies: 9, sequences: 9 });
    const second = await seedSettings(db);
    expect(second).toEqual({ company: false, statuses: 0, serviceTypes: 0, questions: 0, policies: 0, sequences: 0 });
    expect(await db.policySetting.count({ where: { isDraft: true } })).toBe(9);
    expect(await db.numberSequence.findUnique({ where: { key: 'staff' } })).toMatchObject({ prefix: 'A1', digits: 3, lastNumber: 0 });
  });

  it('gives out numbers in order, and never the same one twice under load', async () => {
    await seedSettings(db);
    const now = new Date('2026-12-30T08:00:00Z');
    expect(await nextNumber(db, 'ticket', now)).toBe('TKT-0001');
    expect(await nextNumber(db, 'ticket', now)).toBe('TKT-0002');
    const many = await Promise.all(Array.from({ length: 20 }, () => nextNumber(db, 'ticket', now)));
    expect(new Set(many).size).toBe(20);
    expect(many.every((n) => /^TKT-00(0[3-9]|1\d|2[0-2])$/.test(n))).toBe(true);
  });

  it('starts a yearly sequence again in a new Monrovia year', async () => {
    await seedSettings(db);
    const december = new Date('2026-12-31T12:00:00Z');
    await updateSequence(db, actor, 'invoice', { prefix: 'INV', includeYear: true, digits: 4, nextNumber: 1, resetsYearly: true }, december);
    expect(await nextNumber(db, 'invoice', december)).toBe('INV-2026-0001');
    expect(await nextNumber(db, 'invoice', december)).toBe('INV-2026-0002');
    expect(await nextNumber(db, 'invoice', new Date('2027-01-01T08:00:00Z'))).toBe('INV-2027-0001');
    expect(await db.auditEntry.count({ where: { action: 'numbering.changed' } })).toBe(1);
  });

  it('refuses a next number that was already used', async () => {
    await seedSettings(db);
    const now = new Date('2026-12-30T08:00:00Z');
    await nextNumber(db, 'ticket', now);
    await nextNumber(db, 'ticket', now);
    await expect(
      updateSequence(db, actor, 'ticket', { prefix: 'TKT', includeYear: false, digits: 4, nextNumber: 2, resetsYearly: false }, now),
    ).rejects.toMatchObject({ status: 400, fields: { nextNumber: expect.stringContaining('above 2') } });
  });

  it('keeps exactly one default status per list', async () => {
    await seedSettings(db);
    const created = await createStatusOption(db, actor, {
      kind: 'TICKET',
      code: 'waiting_parts',
      label: 'Waiting for parts',
      position: 5,
      isDefault: true,
      isTerminal: false,
    });
    expect((await defaultStatusFor(db, 'TICKET'))?.id).toBe(created.id);
    expect(await db.statusOption.count({ where: { kind: 'TICKET', isDefault: true } })).toBe(1);
    expect(await db.statusOption.count({ where: { kind: 'PROJECT', isDefault: true } })).toBe(1);

    await expect(
      updateStatusOption(db, actor, created.id, { label: 'Waiting for parts', position: 5, isDefault: true, isTerminal: false, isActive: false }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('moves among active questions and retires without deleting', async () => {
    const type = await createServiceType(db, actor, { code: 'borehole', name: 'Borehole', description: null, position: 1, isActive: true });
    const base = { helpText: null, respondent: 'TECHNICIAN' as const, choices: [], isRequired: true };
    await addQuestion(db, actor, type.id, { ...base, text: 'First', answerType: 'TEXT' });
    await addQuestion(db, actor, type.id, { ...base, text: 'Second', answerType: 'NUMBER' });
    const third = await addQuestion(db, actor, type.id, { ...base, text: 'Third', answerType: 'BOOLEAN' });
    const thirdId = third.id;

    await moveQuestion(db, actor, thirdId, 'up');
    let detail = await getServiceType(db, type.id);
    expect(detail.questions.map((q) => [q.text, q.position])).toEqual([['First', 1], ['Third', 2], ['Second', 3]]);

    const firstId = detail.questions[0]!.id;
    await retireQuestion(db, actor, firstId, 'No longer asked');
    detail = await getServiceType(db, type.id);
    expect(detail.questions.filter((q) => !q.retiredAt).map((q) => q.text)).toEqual(['Third', 'Second']);
    expect(detail.questions.find((q) => q.id === firstId)?.retiredAt).not.toBeNull();
    await expect(moveQuestion(db, actor, firstId, 'down')).rejects.toMatchObject({ status: 400 });
    await expect(retireQuestion(db, actor, firstId, null)).rejects.toMatchObject({ status: 409 });
  });

  it('audits each policy change with its reason, and confirms drafts', async () => {
    await seedSettings(db);
    const result = await updatePolicy(db, actor, {
      values: { attendance_late_after_minutes: '10', attendance_workday_start: '08:00' },
      reason: 'CEO memo, 30 Dec 2026',
    });
    expect(result).toEqual({ changed: ['attendance_late_after_minutes'], confirmed: ['attendance_workday_start'] });
    const entries = await db.auditEntry.findMany({ where: { action: 'policy.changed' } });
    expect(entries).toHaveLength(2);
    expect(entries.every((e) => (e.details as { reason?: string }).reason === 'CEO memo, 30 Dec 2026')).toBe(true);
    // Rest days, the threshold, the three P3 switches and the two day rules are still drafts.
    expect(await db.policySetting.count({ where: { isDraft: true } })).toBe(7);
  });
});
