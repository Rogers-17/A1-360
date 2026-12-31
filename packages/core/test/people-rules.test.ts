import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { buildPermissionMap, coversScope, isAdministrator, missingGrants, scopeWhere } from '../src/auth';
import {
  accountCreate,
  checkDateOfBirth,
  CODE128_PATTERNS,
  CODE128_STOP,
  code128Svg,
  code128Values,
  createsSupervisorLoop,
  employeeContract,
  employeeFields,
  employeePay,
  employmentStatus,
  generateTemporaryPassword,
  normaliseLink,
  profileInput,
  reasonInput,
  roleInput,
  TEMP_PASSWORD_ALPHABET,
  TEMP_PASSWORD_LENGTH,
} from '../src/people';
import { processPhoto, sniffDocument } from '../src/services';

const map = (...grants: [string, 'all' | 'team' | 'projects'][]) => buildPermissionMap(grants.map(([code, scope]) => ({ code, scope })));

describe('record scopes', () => {
  type Where = { supervisor?: { userId: string }; project?: { members: string } };
  const team: Where = { supervisor: { userId: 'me' } };
  const projects: Where = { project: { members: 'me' } };

  it('gives everything for "all", nothing without the code', () => {
    expect(scopeWhere(map(['view_employees', 'all']), 'view_employees', { team })).toEqual({});
    expect(scopeWhere(map(['view_dashboard', 'all']), 'view_employees', { team })).toBeNull();
  });

  it('narrows to the filters held, and never widens a scope with no filter', () => {
    expect(scopeWhere(map(['view_employees', 'team']), 'view_employees', { team })).toEqual(team);
    expect(scopeWhere(map(['view_employees', 'projects']), 'view_employees', { team })).toBeNull();
    expect(scopeWhere(map(['view_employees', 'team'], ['view_employees', 'projects']), 'view_employees', { team, projects })).toEqual({
      OR: [team, projects],
    });
  });

  it('lets "all" cover the narrower scopes, not the other way round', () => {
    expect(coversScope(['all'], 'team')).toBe(true);
    expect(coversScope(['team'], 'team')).toBe(true);
    expect(coversScope(['team'], 'all')).toBe(false);
    expect(coversScope(['team'], 'projects')).toBe(false);
  });

  it('lists the grants an actor could not give', () => {
    const hr = map(['view_employees', 'all'], ['manage_employees', 'team']);
    expect(
      missingGrants(hr, [
        { code: 'view_employees', scope: 'team' },
        { code: 'manage_employees', scope: 'all' },
        { code: 'manage_roles', scope: 'all' },
      ]),
    ).toEqual([
      { code: 'manage_employees', scope: 'all' },
      { code: 'manage_roles', scope: 'all' },
    ]);
  });

  it('calls someone an administrator by what they hold, not a role name', () => {
    expect(isAdministrator(map(['manage_roles', 'all']))).toBe(true);
    expect(isAdministrator(map(['manage_roles', 'team']))).toBe(false);
    expect(isAdministrator(map(['manage_users', 'all']))).toBe(false);
  });
});

describe('staff ID barcode (Code 128 B)', () => {
  it('has 106 distinct symbols, each 11 modules wide with an even bar total', () => {
    const widths = (p: string) => [...p].map(Number);
    expect(new Set(CODE128_PATTERNS).size).toBe(106);
    for (const p of CODE128_PATTERNS) {
      const w = widths(p);
      expect(w.reduce((a, b) => a + b, 0)).toBe(11);
      expect((w[0]! + w[2]! + w[4]!) % 2).toBe(0);
    }
    expect(widths(CODE128_STOP).reduce((a, b) => a + b, 0)).toBe(13);
  });

  it('adds the start symbol and the weighted checksum, and refuses what it cannot encode', () => {
    // 104 + 33·1 + 17·2 + 13·3 + 16·4 + 16·5 + 17·6 = 456, and 456 mod 103 = 44.
    expect(code128Values('A1-001')).toEqual([104, 33, 17, 13, 16, 16, 17, 44]);
    expect(code128Values('A1–001')).toBeNull();
    expect(code128Svg('')).toBeNull();
    expect(code128Svg('A1-001')).toMatch(/^<svg[^>]+viewBox="0 0 \d+ 40"/);
  });
});

describe('people rules', () => {
  it('gives the staff list status: left, probation, or active', () => {
    const today = '2026-12-31';
    const e = (isActive: boolean, contractType: string, probationEndsOn: string | null) => employmentStatus({ isActive, contractType, probationEndsOn }, today);
    expect(e(false, 'probation', '2027-03-01')).toBe('left');
    expect(e(true, 'probation', null)).toBe('probation');
    // A probation contract stays on probation until HR changes the contract type.
    expect(e(true, 'probation', '2026-12-01')).toBe('probation');
    expect(e(true, 'permanent', '2026-12-31')).toBe('probation');
    expect(e(true, 'permanent', '2026-12-30')).toBe('active');
    expect(e(true, 'fixed_term', null)).toBe('active');
  });

  it('spots a reporting-line loop at any depth', () => {
    // 3 reports to 2, 2 reports to 1.
    const supervisorOf = new Map<number, number | null>([
      [1, null],
      [2, 1],
      [3, 2],
    ]);
    expect(createsSupervisorLoop(1, 3, supervisorOf)).toBe(true);
    expect(createsSupervisorLoop(1, 1, supervisorOf)).toBe(true);
    expect(createsSupervisorLoop(3, 1, supervisorOf)).toBe(false);
    // An existing loop in the data does not hang the check.
    expect(createsSupervisorLoop(9, 4, new Map([[4, 5], [5, 4]]))).toBe(false);
  });

  it('makes temporary passwords of 12 unambiguous characters', () => {
    for (let i = 0; i < 50; i++) {
      const password = generateTemporaryPassword();
      expect(password).toHaveLength(TEMP_PASSWORD_LENGTH);
      expect([...password].every((c) => TEMP_PASSWORD_ALPHABET.includes(c))).toBe(true);
    }
    expect(TEMP_PASSWORD_ALPHABET).not.toMatch(/[01ilIoO]/);
    expect(generateTemporaryPassword(() => 0)).toBe('a'.repeat(12));
  });

  it('checks dates of birth against today', () => {
    expect(checkDateOfBirth('2026-12-30', '2026-12-30')).toBe('A date of birth has to be in the past.');
    expect(checkDateOfBirth('2015-01-01', '2026-12-30')).toBe('Check the year: that would make you 11 years old.');
    expect(checkDateOfBirth('1900-01-01', '2026-12-30')).toContain('126 years old');
    expect(checkDateOfBirth('1990-06-15', '2026-12-30')).toBeNull();
  });

  it('adds https to bare links, refuses other schemes and the wrong site', () => {
    expect(normaliseLink('linkedin', 'linkedin.com/in/example')).toEqual({ ok: true, value: 'https://linkedin.com/in/example' });
    expect(normaliseLink('x', 'https://twitter.com/example').ok).toBe(true);
    expect(normaliseLink('website', 'http://example.test')).toEqual({ ok: false, message: 'Links must start with https://' });
    expect(normaliseLink('website', 'javascript:alert(1)')).toEqual({ ok: false, message: 'Links must start with https://' });
    expect(normaliseLink('facebook', 'https://facebook.com.evil.test/x')).toEqual({ ok: false, message: 'That is not a facebook.com address.' });
  });
});

describe('people input schemas', () => {
  it('needs a reason of 3 characters or more', () => {
    expect(reasonInput.safeParse({ reason: ' ok ' }).success).toBe(false);
    expect(reasonInput.parse({ reason: ' Left A-1 ' }).reason).toBe('Left A-1');
  });

  it('dedupes role ids and lower-cases the email', () => {
    const parsed = accountCreate.parse({ name: ' [Technician 3] ', email: 'Tech3@Example.TEST', roleIds: [2, '2', 3] });
    expect(parsed).toMatchObject({ name: '[Technician 3]', email: 'tech3@example.test', roleIds: [2, 3], employee: null });
  });

  it('leaves the staff ID of a new record to the server, needs one when editing, and checks calendar dates', () => {
    const result = accountCreate.safeParse({ name: 'x', email: 'x@example.test', roleIds: [1], employee: { staffId: '', startDate: '2026-02-30' } });
    expect(result.success).toBe(false);
    expect(result.error!.issues.map((i) => i.path.join('.'))).toEqual(['employee.startDate']);
    const created = accountCreate.parse({ name: 'x', email: 'x@example.test', roleIds: [1], employee: { staffId: 'typed' } });
    expect(created.employee).not.toHaveProperty('staffId');
    expect(employeeFields.safeParse({ staffId: '' }).success).toBe(false);
  });

  it('refuses unknown permission codes and the same code twice', () => {
    expect(roleInput.safeParse({ name: 'T', grants: [{ code: 'fly_planes', scope: 'all' }] }).success).toBe(false);
    expect(
      roleInput.safeParse({
        name: 'T',
        grants: [
          { code: 'view_employees', scope: 'all' },
          { code: 'view_employees', scope: 'team' },
        ],
      }).success,
    ).toBe(false);
  });

  it('turns blank profile fields into nulls and checks phone numbers', () => {
    expect(profileInput.parse({ personalPhone: '', emergencyName: '  ' })).toMatchObject({ personalPhone: null, emergencyName: null, showBirthday: true });
    expect(profileInput.safeParse({ personalPhone: 'call me' }).success).toBe(false);
  });
});

describe('photo processing', () => {
  it('makes a 400×400 JPEG from a wide PNG', async () => {
    const png = await sharp({ create: { width: 900, height: 500, channels: 4, background: { r: 20, g: 15, b: 57, alpha: 0.5 } } }).png().toBuffer();
    const out = await processPhoto(png);
    const meta = await sharp(out).metadata();
    expect(meta).toMatchObject({ format: 'jpeg', width: 400, height: 400 });
  });

  it('refuses a file that is not a photo', async () => {
    await expect(processPhoto(Buffer.from('%PDF-1.7 not an image'))).rejects.toMatchObject({ status: 400 });
    const gif = await sharp({ create: { width: 10, height: 10, channels: 3, background: '#fff' } }).gif().toBuffer();
    await expect(processPhoto(gif)).rejects.toMatchObject({ message: 'Use a JPEG, PNG or WebP photo.' });
  });
});

describe('documents and pay input (P3)', () => {
  it('recognises PDF, JPEG and PNG by their first bytes, whatever the name', () => {
    expect(sniffDocument(Buffer.from('%PDF-1.7 rest'))?.ext).toBe('pdf');
    expect(sniffDocument(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0]))?.ext).toBe('jpg');
    expect(sniffDocument(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))?.ext).toBe('png');
    expect(sniffDocument(Buffer.from('GIF89a'))).toBeNull();
    expect(sniffDocument(Buffer.from('<html>'))).toBeNull();
  });

  it('takes salary as a plain amount and account numbers without symbols', () => {
    expect(employeePay.parse({ basicSalary: '850.5' }).basicSalary).toBe('850.5');
    expect(employeePay.parse({}).basicSalary).toBeNull();
    expect(employeePay.safeParse({ basicSalary: '1,200' }).success).toBe(false);
    expect(employeePay.safeParse({ accountNumber: '12<script>' }).success).toBe(false);
  });

  it('needs a known contract type', () => {
    expect(employeeContract.safeParse({ contractType: 'forever' }).success).toBe(false);
    expect(employeeContract.parse({ contractType: 'fixed_term', contractEndsOn: '2027-05-31' }).contractEndsOn).toBe('2027-05-31');
  });
});
