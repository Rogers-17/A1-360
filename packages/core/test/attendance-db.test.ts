/**
 * Attendance (P3 part B) against a real MySQL database: check-in under
 * load, door and printed codes, the phone rules, corrections, the roll-call,
 * the payroll CSV and the absence email. Runs only when TEST_DATABASE_URL
 * names a `_test` database. Placeholder names only.
 */
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { doorToken, hashSecret, staffToken, windowOf, correctionInput, dayCorrectionInput, MONTH_CSV_HEADER, REGISTER_CSV_HEADER } from '../src/attendance';
import { createPrisma, poolConfigFromUrl, type PrismaClient } from '../src/db';
import {
  absenceMessage,
  absenceTemplate,
  approveCorrection,
  attendanceEmails,
  cardScan,
  checkIn,
  checkInEmail,
  codesOverview,
  recordDay,
  recordEmailOutcome,
  testEmail,
  updateAttendanceEmail,
  CheckInRefused,
  currentDoorCode,
  decidePhoneRequest,
  employeeAttendance,
  makeCorrection,
  monthCsv,
  myAttendance,
  permissionMapOf,
  planAbsenceEmails,
  requestCorrection,
  requestDayCorrection,
  requestPhoneMove,
  registerCsv,
  rollCall,
} from '../src/services';
import { seedPermissionsAndRoles } from '../src/seed/roles';

const url = process.env.TEST_DATABASE_URL;
const here = path.dirname(fileURLToPath(import.meta.url));
const SECRET = 'db-test-secret-0123456789abcdef0123456789';
const MON = '2026-12-14';
const at = (day: string, hhmm: string, ss = '00') => new Date(`${day}T${hhmm}:${ss}.000Z`);

describe.skipIf(!url)('attendance in the database', () => {
  let db: PrismaClient;
  let seq = 0;

  const roleId = async (key: string) => (await db.role.findFirstOrThrow({ where: { key }, select: { id: true } })).id;

  async function person(name: string, roleKeys: string[], options: { supervisorId?: number; departmentId?: number; endedAt?: Date } = {}) {
    seq += 1;
    const id = `att-test-${seq}`;
    await db.user.create({ data: { id, name, email: `a${seq}@attendance.test` } });
    await db.userProfile.create({ data: { userId: id, isActive: true, mustChangePassword: false } });
    for (const key of roleKeys) await db.userRole.create({ data: { userId: id, roleId: await roleId(key) } });
    const employee = await db.employee.create({
      data: {
        userId: id,
        staffId: `ATT-${String(seq).padStart(3, '0')}`,
        supervisorId: options.supervisorId ?? null,
        departmentId: options.departmentId ?? null,
        startDate: new Date('2026-01-05T00:00:00Z'),
        ...(options.endedAt ? { endedAt: options.endedAt, isActive: false } : {}),
      },
    });
    return { id, employeeId: employee.id };
  }

  const actor = async (userId: string) => ({ userId, permissions: await permissionMapOf(db, userId) });
  const policy = (key: string, value: string) => db.policySetting.upsert({ where: { key }, create: { key, value }, update: { value, isDraft: false } });

  async function pairedScreen(place = 'Head office') {
    return db.doorScreen.create({ data: { name: 'Front door', place, rotationSeconds: 20, cookieHash: hashSecret(`cookie-${place}-${seq}`) } });
  }
  const code = (screenId: number, now: Date, windowsBack = 0) => doorToken(SECRET, screenId, windowOf(now, 20) - windowsBack);
  let req = 0;
  const scanAs = (userId: string, c: string, now: Date, phone = `phone-${userId}`, requestId = `req-${++req}-0000`) =>
    checkIn(db, { userId }, { code: c, requestId }, { hash: hashSecret(phone), userAgent: 'test' }, { now, secret: SECRET });
  const refusal = async (p: Promise<unknown>) => {
    try {
      await p;
      return 'accepted';
    } catch (error) {
      if (error instanceof CheckInRefused) return error.reason;
      throw error;
    }
  };

  async function clean() {
    await db.attendanceEmail.deleteMany({});
    // A replacing correction points at the one it replaces: unlink them first.
    await db.attendanceCorrection.updateMany({ data: { replacesId: null } });
    await db.attendanceCorrection.deleteMany({});
    await db.attendanceScan.deleteMany({});
    await db.printedCode.deleteMany({});
    await db.doorScreen.deleteMany({});
    await db.phoneChangeRequest.deleteMany({});
    await db.attendanceDevice.deleteMany({});
    await db.attendanceHoliday.deleteMany({});
    await db.cronRun.deleteMany({});
    await db.auditEntry.deleteMany({});
    await db.employee.updateMany({ data: { supervisorId: null } });
    await db.employee.deleteMany({});
    await db.department.deleteMany({});
    await db.user.deleteMany({});
  }

  beforeAll(async () => {
    const database = poolConfigFromUrl(url!).database ?? '';
    if (!database.endsWith('_test')) throw new Error('TEST_DATABASE_URL must name a database ending in _test.');
    execSync('npx prisma migrate deploy', { cwd: path.resolve(here, '..'), env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
    db = createPrisma(url!);
    await seedPermissionsAndRoles(db);
  }, 120_000);

  beforeEach(async () => {
    await clean();
    await policy('attendance_workday_start', '08:00');
    await policy('attendance_late_after_minutes', '15');
    await policy('leave_rest_days', '6');
    await policy('attendance_one_phone', 'off');
    await policy('attendance_absence_email_at', 'off');
    await policy('attendance_workday_end', 'off');
    await policy('attendance_half_day_hours', 'off');
  });

  afterAll(async () => {
    if (!db) return;
    await clean();
    await db.policySetting.deleteMany({ where: { key: { in: ['attendance_one_phone', 'attendance_absence_email_at', 'attendance_workday_end', 'attendance_half_day_hours'] } } });
    await db.$disconnect();
  });

  it('records one check-in when twenty arrive at once, and answers a repeated request the same way', async () => {
    const w = await person('[Technician 1]', ['technician']);
    const screen = await pairedScreen();
    const now = at(MON, '07:58');
    const results = await Promise.all(Array.from({ length: 20 }, () => refusal(scanAs(w.id, code(screen.id, now), now))));
    expect(results.filter((r) => r === 'accepted')).toHaveLength(1);
    expect(results.filter((r) => r === 'too_soon')).toHaveLength(19);
    expect(await db.attendanceScan.count({ where: { employeeId: w.employeeId, result: 'accepted' } })).toBe(1);

    const later = at(MON, '17:00');
    const first = await scanAs(w.id, code(screen.id, later), later, undefined, 'repeat-me-0001');
    const again = await scanAs(w.id, code(screen.id, later), later, undefined, 'repeat-me-0001');
    expect(first).toMatchObject({ kind: 'out', repeated: false });
    expect(again).toMatchObject({ kind: 'out', repeated: true, scanId: first.scanId });
  });

  it('shows the door screen its last check-ins with department and on time or late', async () => {
    const dept = await db.department.create({ data: { name: 'Technical' } });
    const early = await person('[Technician 1]', ['technician'], { departmentId: dept.id });
    const lateOne = await person('[Technician 2]', ['technician']);
    const screen = await pairedScreen();
    await scanAs(early.id, code(screen.id, at(MON, '07:58')), at(MON, '07:58'));
    await scanAs(lateOne.id, code(screen.id, at(MON, '08:31')), at(MON, '08:31'));
    await scanAs(early.id, code(screen.id, at(MON, '17:00')), at(MON, '17:00'));

    const door = await currentDoorCode(db, `cookie-Head office-${seq}`, SECRET, 'https://360.example.test', at(MON, '17:01'));
    expect(door.todayCount).toBe(3);
    expect(door.recent.map((r) => [r.name, r.department, r.kind, r.late])).toEqual([
      ['[Technician 1]', 'Technical', 'out', false],
      ['[Technician 2]', null, 'in', true],
      ['[Technician 1]', 'Technical', 'in', false],
    ]);
  });

  it('accepts the current and previous door code only, and keeps every refused attempt', async () => {
    const w = await person('[Technician 2]', ['technician']);
    const screen = await pairedScreen();
    const now = at(MON, '07:50');
    expect(await refusal(scanAs(w.id, code(screen.id, now, 2), now))).toBe('code_expired');
    expect(await refusal(scanAs(w.id, `d1.${screen.id}.${windowOf(now, 20)}.${'A'.repeat(22)}`, now))).toBe('code_unknown');
    expect(await refusal(scanAs(w.id, code(screen.id, now, 1), now))).toBe('accepted');

    await db.doorScreen.update({ where: { id: screen.id }, data: { cookieHash: null } });
    const later = at(MON, '17:00');
    expect(await refusal(scanAs(w.id, code(screen.id, later), later))).toBe('screen_unpaired');
    const refused = await db.attendanceScan.findMany({ where: { employeeId: w.employeeId, result: 'refused' }, select: { refusedReason: true } });
    expect(refused.map((r) => r.refusedReason).sort()).toEqual(['code_expired', 'code_unknown', 'screen_unpaired']);
  });

  it('refuses a stopped printed code before an expired one', async () => {
    const w = await person('[Technician 3]', ['technician']);
    const stoppedAndOld = await db.printedCode.create({ data: { place: 'Site A', version: 1, token: 'a'.repeat(32), validUntil: new Date('2026-12-01T00:00:00Z'), stoppedAt: at('2026-11-30', '10:00') } });
    await db.printedCode.create({ data: { place: 'Site B', version: 1, token: 'b'.repeat(32), validUntil: new Date('2026-12-01T00:00:00Z') } });
    await db.printedCode.create({ data: { place: 'Site C', version: 1, token: 'c'.repeat(32), validUntil: new Date(`${MON}T00:00:00Z`) } });
    const now = at(MON, '08:00');
    expect(await refusal(scanAs(w.id, `p1.${stoppedAndOld.token}`, now))).toBe('code_stopped');
    expect(await refusal(scanAs(w.id, `p1.${'b'.repeat(32)}`, now))).toBe('code_expired');
    // Valid up to and including its last day.
    expect(await refusal(scanAs(w.id, `p1.${'c'.repeat(32)}`, now))).toBe('accepted');
  });

  it('lets one phone check in one person a day, and ties a phone to a person while the switch is on', async () => {
    const a = await person('[Technician 4]', ['technician']);
    const b = await person('[Technician 5]', ['technician']);
    const hr = await person('[HR 1]', ['hr']);
    const screen = await pairedScreen();
    const now = at(MON, '07:55');
    expect(await refusal(scanAs(a.id, code(screen.id, now), now, 'shared-phone'))).toBe('accepted');
    expect(await refusal(scanAs(b.id, code(screen.id, now), now, 'shared-phone'))).toBe('device_shared');

    await policy('attendance_one_phone', 'on');
    const tue = at('2026-12-15', '07:55');
    expect(await refusal(scanAs(b.id, code(screen.id, tue), tue, 'b-old-phone'))).toBe('accepted');
    const tueOut = at('2026-12-15', '17:00');
    expect(await refusal(scanAs(b.id, code(screen.id, tueOut), tueOut, 'b-new-phone'))).toBe('device_tied');

    expect(await requestPhoneMove(db, { userId: b.id }, hashSecret('b-new-phone'))).toEqual({ status: 'pending' });
    const request = await db.phoneChangeRequest.findFirstOrThrow({ where: { userId: b.id } });
    await decidePhoneRequest(db, { userId: hr.id }, request.id, 'move', tueOut);
    expect(await refusal(scanAs(b.id, code(screen.id, tueOut), tueOut, 'b-new-phone'))).toBe('accepted');
  });

  it('judges lateness to the minute and keeps the day before when a new day starts', async () => {
    const early = await person('[Technician 6]', ['technician']);
    const late = await person('[Technician 7]', ['technician']);
    const screen = await pairedScreen();
    const onTime = at(MON, '08:15', '59');
    const oneLate = at(MON, '08:16');
    expect((await scanAs(early.id, code(screen.id, onTime), onTime)).late).toBe(false);
    expect((await scanAs(late.id, code(screen.id, oneLate), oneLate)).late).toBe(true);
    const out = at(MON, '17:00');
    await scanAs(early.id, code(screen.id, out), out);
    const tue = at('2026-12-15', '08:00');
    await scanAs(early.id, code(screen.id, tue), tue);

    const mine = await myAttendance(db, early.id, '2026-12', at('2026-12-15', '09:00'));
    const monday = mine.days.find((d) => d.day === MON)!;
    expect(monday).toMatchObject({ status: 'present', noCheckOut: false });
    expect(monday.minutes).toBe(524);
    expect(mine.today).toMatchObject({ status: 'present', checkedIn: true });
  });

  it('lays corrections on top of the scans, within the right people, never your own', async () => {
    const boss = await person('[Supervisor 1]', ['supervisor']);
    const otherBoss = await person('[Supervisor 2]', ['supervisor']);
    const hr = await person('[HR 5]', ['hr']);
    const w = await person('[Technician 8]', ['technician'], { supervisorId: boss.employeeId });
    const screen = await pairedScreen();
    const morning = at(MON, '09:40');
    const scan = await scanAs(w.id, code(screen.id, morning), morning);
    const now = at('2026-12-15', '10:00');

    // The worker forgot to check out: asks, the supervisor approves.
    const asked = await requestCorrection(db, { userId: w.id }, correctionInput.parse({ day: MON, type: 'add_out', time: '17:10', reasonCode: 'forgot_out' }), now);
    expect(asked.status).toBe('requested');
    await expect(approveCorrection(db, await actor(otherBoss.id), asked.id, now)).rejects.toMatchObject({ status: 404 });
    expect((await approveCorrection(db, await actor(boss.id), asked.id, now)).status).toBe('approved');

    // HR, who may correct everyone, still can't correct their own record; a supervisor can't reach outside their team.
    await expect(makeCorrection(db, await actor(hr.id), hr.employeeId, correctionInput.parse({ day: MON, type: 'excused', reasonCode: 'on_leave' }), now)).rejects.toMatchObject({
      status: 403,
      code: 'own_attendance',
    });
    await expect(makeCorrection(db, await actor(otherBoss.id), w.employeeId, correctionInput.parse({ day: MON, type: 'excused', reasonCode: 'on_leave' }), now)).rejects.toMatchObject({ status: 404 });

    // A removed scan can't be moved afterwards.
    await makeCorrection(db, await actor(boss.id), w.employeeId, correctionInput.parse({ day: MON, type: 'void_scan', scanId: scan.scanId, reasonCode: 'scanned_by_mistake' }), now);
    await expect(
      makeCorrection(db, await actor(boss.id), w.employeeId, correctionInput.parse({ day: MON, type: 'change_time', scanId: scan.scanId, time: '08:00', reasonCode: 'other', note: 'Testing' }), now),
    ).rejects.toMatchObject({ status: 409 });

    const original = await db.attendanceScan.findUniqueOrThrow({ where: { id: scan.scanId } });
    expect(original.at.toISOString()).toBe(morning.toISOString());
    const record = await employeeAttendance(db, await actor(boss.id), w.employeeId, '2026-12', now);
    expect(record.canCorrect).toBe(true);
    expect(record.days.find((d) => d.day === MON)).toMatchObject({ status: 'absent', firstIn: null, corrections: 2 });
    expect(await db.auditEntry.count({ where: { action: { startsWith: 'attendance.correction_' } } })).toBe(3);
  });

  it('turns the "Ask for a correction" dialog into moved or added scans, all or none', async () => {
    const w = await person('[Technician 1]', ['technician']);
    const screen = await pairedScreen();
    await scanAs(w.id, code(screen.id, at(MON, '08:40')), at(MON, '08:40'));
    const now = at('2026-12-16', '09:00');
    const ask = (body: object) => requestDayCorrection(db, { userId: w.id }, dayCorrectionInput.parse(body), now);

    // A check-in exists, so the clock-in moves it; there is no check-out, so one is added.
    const made = await ask({ day: MON, in: '07:55', out: '17:05', reasonCode: 'screen_down' });
    expect(made.map((c) => [c.type, c.status, c.scan?.kind ?? null])).toEqual([
      ['change_time', 'requested', 'in'],
      ['add_out', 'requested', null],
    ]);

    // No time: only the day-wide reasons are accepted.
    const offSite = await ask({ day: '2026-12-15', reasonCode: 'off_site' });
    expect(offSite.map((c) => c.type)).toEqual(['off_site']);
    await expect(ask({ day: '2026-12-15', reasonCode: 'forgot_in' })).rejects.toMatchObject({ status: 400 });

    // A bad second half (a clock-out later than now) writes nothing, not even the good clock-in.
    const before = await db.attendanceCorrection.count();
    await expect(ask({ day: '2026-12-16', in: '08:00', out: '10:00', reasonCode: 'forgot_in' })).rejects.toMatchObject({ status: 400 });
    expect(await db.attendanceCorrection.count()).toBe(before);
    expect(() => dayCorrectionInput.parse({ day: MON, in: '17:00', out: '08:00', reasonCode: 'forgot_out' })).toThrow();
  });

  it('lists who is in, late and absent, leaving out people who had left', async () => {
    const hr = await person('[HR 2]', ['hr']);
    const inOne = await person('[Technician 9]', ['technician']);
    await person('[Technician 10]', ['technician']);
    await person('[Former 1]', ['technician'], { endedAt: new Date('2026-12-01T00:00:00Z') });
    const screen = await pairedScreen();
    const t = at(MON, '08:30');
    await scanAs(inOne.id, code(screen.id, t), t);
    const call = await rollCall(db, await actor(hr.id), { date: MON }, at('2026-12-15', '09:00'));
    const names = call.rows.map((r) => r.name);
    expect(names).not.toContain('[Former 1]');
    expect(call.rows.find((r) => r.name === '[Technician 10]')?.status).toBe('absent');
    expect(call.rows.find((r) => r.name === '[Technician 9]')?.status).toBe('late');
    expect(call.counts).toMatchObject({ in: 1, late: 1 });
  });

  it('exports the month with Palm Nova’s header and defused cells', async () => {
    const hr = await person('[HR 3]', ['hr']);
    const dept = await db.department.create({ data: { name: '=Field Ops' } });
    await person('[Technician] Eleven', ['technician'], { departmentId: dept.id });
    const { csv } = await monthCsv(db, await actor(hr.id), '2026-12', at('2026-12-31', '12:00'));
    const [header, ...rows] = csv.trim().split('\r\n');
    expect(header).toBe(MONTH_CSV_HEADER.join(','));
    expect(rows.find((r) => r.includes('Eleven'))).toContain(`'=Field Ops`);
  });

  it('marks a half day through a correction, flags leaving early, and lists both in the daily register', async () => {
    await policy('attendance_workday_end', '17:00');
    await policy('attendance_half_day_hours', '4');
    const hr = await person('[HR 6]', ['hr']);
    const boss = await person('[Supervisor 4]', ['supervisor']);
    const w = await person('[Technician 13]', ['technician'], { supervisorId: boss.employeeId });
    const screen = await pairedScreen();
    const morning = at(MON, '07:58');
    await scanAs(w.id, code(screen.id, morning), morning);
    const early = at(MON, '16:30');
    await scanAs(w.id, code(screen.id, early), early);
    const tueNow = at('2026-12-15', '12:00');
    const asked = await requestCorrection(db, { userId: w.id }, correctionInput.parse({ day: '2026-12-15', type: 'half_day', reasonCode: 'half_day_agreed' }), tueNow);
    await approveCorrection(db, await actor(boss.id), asked.id, tueNow);

    const mine = await myAttendance(db, w.id, '2026-12', at('2026-12-16', '09:00'));
    expect(mine.days.find((d) => d.day === MON)).toMatchObject({ status: 'present', leftEarly: true });
    expect(mine.days.find((d) => d.day === '2026-12-15')!.status).toBe('half_day');
    expect(mine.totals).toMatchObject({ halfDays: 1, leftEarly: 1 });

    const { csv } = await registerCsv(db, await actor(hr.id), '2026-12', at('2026-12-16', '09:00'));
    const [header, ...rows] = csv.trim().split('\r\n');
    expect(header).toBe(REGISTER_CSV_HEADER.join(','));
    expect(rows.find((r) => r.includes('[Technician 13]') && r.includes(MON))).toContain('present,07:58,16:30,8.53,no,yes,no,0');
    expect(rows.find((r) => r.includes('[Technician 13]') && r.includes('2026-12-15'))).toContain('half_day');
  });

  it('plans the absence email once a day, only when switched on and after its time', async () => {
    await person('[HR 4]', ['hr']);
    const boss = await person('[Supervisor 3]', ['supervisor']);
    await person('[Technician 12]', ['technician'], { supervisorId: boss.employeeId });
    const now = at(MON, '09:30');
    expect(await planAbsenceEmails(db, now)).toEqual({ send: false, reason: 'off' });
    await policy('attendance_absence_email_at', '10:00');
    expect(await planAbsenceEmails(db, now)).toEqual({ send: false, reason: 'too_early' });

    const plan = await planAbsenceEmails(db, at(MON, '10:05'));
    if (!plan.send) throw new Error(`expected a plan, got ${plan.reason}`);
    const toBoss = plan.lists.find((l) => l.name === '[Supervisor 3]');
    expect(toBoss?.people.map((p) => p.name)).toEqual(['[Technician 12]']);
    expect(plan.lists.find((l) => l.name === '[HR 4]')?.people.length).toBe(plan.absent);
    expect(await planAbsenceEmails(db, at(MON, '10:10'))).toEqual({ send: false, reason: 'already_sent' });
  });
  it('records staff cards at a door tablet through the same check-in rules', async () => {
    const w = await person('[Technician 1]', ['technician']);
    const left = await person('[Technician 2]', ['technician'], { endedAt: new Date('2026-11-30T00:00:00Z') });
    const staffId = async (employeeId: number) => (await db.employee.findUniqueOrThrow({ where: { id: employeeId }, select: { staffId: true } })).staffId;
    const card = async (employeeId: number, version = 1, secret = SECRET) => staffToken(secret, await staffId(employeeId), version);
    await db.doorScreen.create({ data: { name: 'Card tablet', place: 'Head office', mode: 'staff_cards', cookieHash: hashSecret('card-tablet-cookie') } });
    await db.doorScreen.create({ data: { name: 'Code only', place: 'Store', mode: 'door_code', cookieHash: hashSecret('code-only-cookie') } });
    const scan = async (code: string, now: Date, cookie = 'card-tablet-cookie') => cardScan(db, cookie, code, { userAgent: 'tablet' }, { now, secret: SECRET });

    const first = await scan(await card(w.employeeId), at(MON, '08:20'));
    expect(first).toMatchObject({ result: 'in', late: true, judged: true, person: { name: '[Technician 1]', gender: null } });
    expect(await scan(await card(w.employeeId), at(MON, '08:20', '40'))).toMatchObject({ result: 'repeat', kind: 'in', at: at(MON, '08:20').toISOString() });
    expect(await scan(await card(w.employeeId), at(MON, '17:02'))).toMatchObject({ result: 'out' });
    const accepted = await db.attendanceScan.findMany({ where: { employeeId: w.employeeId, result: 'accepted' }, select: { method: true, deviceHash: true } });
    expect(accepted).toEqual([
      { method: 'staff_card', deviceHash: null },
      { method: 'staff_card', deviceHash: null },
    ]);

    // A card from before a reissue, and one for someone who left, are refused and kept in the log.
    await db.employee.update({ where: { id: w.employeeId }, data: { qrVersion: 2 } });
    expect(await scan(await card(w.employeeId, 1), at(MON, '17:30'))).toMatchObject({ result: 'refused', person: { name: '[Technician 1]' } });
    expect(await scan(await card(left.employeeId), at(MON, '17:31'))).toMatchObject({ result: 'refused', person: null });
    expect((await db.attendanceScan.findMany({ where: { result: 'refused' }, select: { refusedReason: true }, orderBy: { id: 'asc' } })).map((r) => r.refusedReason)).toEqual(['card_old', 'card_inactive']);

    // A made-up card can't be tied to anyone: refused, nothing recorded.
    const before = await db.attendanceScan.count();
    expect(await scan(await card(w.employeeId, 2, 'another-secret-0123456789abcdef0123'), at(MON, '17:32'))).toMatchObject({ result: 'refused', person: null });
    expect(await scan('d1.1.2.aaaaaaaaaaaaaaaaaaaaaa', at(MON, '17:33'))).toMatchObject({ result: 'refused' });
    expect(await db.attendanceScan.count()).toBe(before);

    // Only a paired tablet set to read cards takes them.
    await expect(scan(await card(w.employeeId, 2), at(MON, '17:34'), 'code-only-cookie')).rejects.toMatchObject({ status: 409, code: 'cards_off' });
    await expect(scan(await card(w.employeeId, 2), at(MON, '17:34'), 'not-a-tablet')).rejects.toMatchObject({ status: 403, code: 'screen_not_paired' });

    const o = await codesOverview(db, at(MON, '18:00'));
    expect(o.kpis.checkedIn).toMatchObject({ total: 1, card: 1, door: 0 });
    expect(o.kpis.cardScans).toBe(2);
    expect(o.scans.find((x) => x.result === 'accepted')).toMatchObject({ method: 'Staff card', methodKey: 'staff_card', where: 'Card tablet', device: null });
  });

  it('builds the attendance emails from the templates, counts sends and failures, and audits changes', async () => {
    const w = await person('[Technician 1]', ['technician']);
    const hr = await person('[HR officer]', ['hr']);
    const screen = await pairedScreen();
    const inScan = await scanAs(w.id, code(screen.id, at(MON, '08:05')), at(MON, '08:05'));

    // Off by default.
    expect(await checkInEmail(db, inScan.scanId, false)).toBeNull();
    expect((await attendanceEmails(db)).map((e) => [e.kind, e.enabled, e.sentCount])).toEqual([
      ['check_in', false, 0],
      ['absence', false, 0],
    ]);

    await updateAttendanceEmail(db, { userId: hr.id }, 'check_in', { enabled: true, subject: 'In {{date}} {{nope}}', body: 'Hi {{name}}, {{staff_id}} at {{time}}: {{status}}.' });
    const audit = await db.auditEntry.findFirstOrThrow({ where: { action: 'attendance.email_updated' } });
    expect(audit.summary).toBe('Changed the check-in email (switched on)');
    const staffId = (await db.employee.findUniqueOrThrow({ where: { id: w.employeeId }, select: { staffId: true } })).staffId;
    expect(await checkInEmail(db, inScan.scanId, false)).toEqual({
      to: expect.stringMatching(/@attendance\.test$/),
      subject: 'In Monday 14 December 2026 {{nope}}',
      text: `Hi [Technician 1], ${staffId} at 8:05 AM: On time.`,
    });
    // Saving the same values again changes nothing and logs nothing.
    await updateAttendanceEmail(db, { userId: hr.id }, 'check_in', { enabled: true, subject: 'In {{date}} {{nope}}', body: 'Hi {{name}}, {{staff_id}} at {{time}}: {{status}}.' });
    expect(await db.auditEntry.count({ where: { action: 'attendance.email_updated' } })).toBe(1);

    const outScan = await scanAs(w.id, code(screen.id, at(MON, '17:00')), at(MON, '17:00'));
    expect(await checkInEmail(db, outScan.scanId, false)).toBeNull();

    await recordEmailOutcome(db, 'check_in', true, at(MON, '08:06'));
    await recordEmailOutcome(db, 'check_in', false, at(MON, '08:07'), 2);
    await recordEmailOutcome(db, 'absence', true, at(MON, '10:00'), 3);
    const [ci, ab] = await attendanceEmails(db);
    expect(ci).toMatchObject({ sentCount: 1, failedCount: 2, lastFailedAt: at(MON, '08:07').toISOString(), updatedBy: '[HR officer]' });
    expect(ab).toMatchObject({ sentCount: 3, failedCount: 0, enabled: false });

    // The absence email has no switch of its own (its send time is the switch); the list and link are always added.
    await updateAttendanceEmail(db, { userId: hr.id }, 'absence', { enabled: true, subject: 'Absent {{date}}', body: 'Dear {{name}}, today ({{date}}):' });
    const t = await absenceTemplate(db);
    expect((await attendanceEmails(db))[1]!.enabled).toBe(false);
    const m = absenceMessage(t, { to: 'sup@attendance.test', name: '[Supervisor]', people: [{ name: '[Technician 1]', staffId }] }, MON, 'https://360.example/');
    expect(m.subject).toBe('Absent Monday 14 December 2026');
    expect(m.text).toBe(`Dear [Supervisor], today (Monday 14 December 2026):\n\n- [Technician 1] (${staffId})\n\nIf someone is on leave, working off-site or forgot to scan, record it as a correction:\nhttps://360.example/hr/attendance`);

    const test = await testEmail(db, { userId: hr.id }, 'check_in', { subject: 'Hi {{name}}', body: 'Status {{status}}' }, 'https://360.example', at(MON, '09:00'));
    expect(test).toMatchObject({ subject: '[Test] Hi [HR officer]', text: 'Status On time', to: expect.stringMatching(/@attendance\.test$/) });
  });
  it('lets HR sign someone in and out by hand for a day, change the times, and never their own', async () => {
    const hr = await person('[HR officer]', ['hr']);
    const w = await person('[Technician 1]', ['technician']);
    const screen = await pairedScreen();
    const day = { reasonCode: 'forgot_in' as const, note: '' };
    const row = async (now: Date, date = MON) => (await rollCall(db, await actor(hr.id), { date }, now)).rows.find((r) => r.employeeId === w.employeeId)!;

    // Absent, then signed in by HR: the roll-call shows the time and "Recorded by HR".
    expect((await row(at(MON, '09:00'))).status).toBe('not_in_yet');
    await recordDay(db, await actor(hr.id), w.employeeId, { day: MON, in: '08:10', out: '', ...day }, at(MON, '09:00'));
    expect(await row(at(MON, '09:00'))).toMatchObject({ status: 'present', firstIn: at(MON, '08:10').toISOString(), method: 'Recorded by HR', stillIn: true });

    // Changing that time replaces HR's earlier entry, which stays on record but no longer counts.
    await recordDay(db, await actor(hr.id), w.employeeId, { day: MON, in: '08:40', out: '', ...day }, at(MON, '09:05'));
    expect(await row(at(MON, '09:05'))).toMatchObject({ firstIn: at(MON, '08:40').toISOString(), late: true, method: 'Recorded by HR' });
    const adds = await db.attendanceCorrection.findMany({ where: { employeeId: w.employeeId, type: 'add_in' }, orderBy: { id: 'asc' }, select: { id: true, replacesId: true, status: true } });
    expect(adds).toEqual([
      { id: adds[0]!.id, replacesId: null, status: 'approved' },
      { id: adds[1]!.id, replacesId: adds[0]!.id, status: 'approved' },
    ]);

    // A sign-out by hand, then a door scan the next day whose time HR moves.
    await recordDay(db, await actor(hr.id), w.employeeId, { day: MON, in: '', out: '17:05', reasonCode: 'forgot_out', note: '' }, at(MON, '18:00'));
    expect(await row(at(MON, '18:00'))).toMatchObject({ lastOut: at(MON, '17:05').toISOString(), stillIn: false });
    const TUE = '2026-12-15';
    await scanAs(w.id, code(screen.id, at(TUE, '08:20')), at(TUE, '08:20'));
    expect((await row(at(TUE, '09:00'), TUE)).method).toBe('Door screen');
    await recordDay(db, await actor(hr.id), w.employeeId, { day: TUE, in: '07:55', out: '', reasonCode: 'screen_down', note: '' }, at(TUE, '09:00'));
    expect(await row(at(TUE, '09:00'), TUE)).toMatchObject({ firstIn: at(TUE, '07:55').toISOString(), late: false, method: 'Door screen · time corrected' });
    expect(await db.attendanceCorrection.count({ where: { employeeId: w.employeeId, day: new Date(`${TUE}T00:00:00Z`), type: 'change_time' } })).toBe(1);

    // Each change is audited with who made it; nobody records their own day; times can't be in the future.
    expect(await db.auditEntry.count({ where: { action: 'attendance.correction_made', actorId: hr.id } })).toBe(4);
    await expect(recordDay(db, await actor(hr.id), (await db.employee.findUniqueOrThrow({ where: { userId: hr.id } })).id, { day: MON, in: '08:00', out: '', ...day }, at(MON, '09:00'))).rejects.toMatchObject({ code: 'own_attendance' });
    await expect(recordDay(db, await actor(hr.id), w.employeeId, { day: TUE, in: '', out: '23:00', reasonCode: 'forgot_out', note: '' }, at(TUE, '09:30'))).rejects.toMatchObject({ code: 'invalid_input' });
  });
});
