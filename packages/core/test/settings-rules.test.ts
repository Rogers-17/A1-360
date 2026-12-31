import { describe, expect, it } from 'vitest';
import {
  checkSequenceChange,
  checkStatusChange,
  formatNumber,
  lastUsedThisPeriod,
  monroviaYear,
  moveInList,
  patternLabel,
  questionCreate,
  serviceTypeCreate,
  statusCreate,
  companyInput,
  numberingUpdate,
} from '../src/settings';

describe('numbering formats', () => {
  it('formats TKT-0001 and PO-2027-0001', () => {
    expect(formatNumber({ prefix: 'TKT', includeYear: false, digits: 4 }, 1, 2027)).toBe('TKT-0001');
    expect(formatNumber({ prefix: 'PO', includeYear: true, digits: 4 }, 12, 2027)).toBe('PO-2027-0012');
    expect(patternLabel({ prefix: 'PO', includeYear: true, digits: 5 })).toBe('PO-YYYY-00000');
  });

  it('uses the Monrovia calendar year', () => {
    expect(monroviaYear(new Date('2026-12-31T23:59:00Z'))).toBe(2026);
    expect(monroviaYear(new Date('2027-01-01T00:00:00Z'))).toBe(2027);
  });

  it('a yearly sequence starts again in a new year', () => {
    const seq = { prefix: 'PO', includeYear: true, digits: 4, lastNumber: 41, periodYear: 2026, resetsYearly: true };
    expect(lastUsedThisPeriod(seq, 2026)).toBe(41);
    expect(lastUsedThisPeriod(seq, 2027)).toBe(0);
  });
});

describe('numbering changes never give out a number twice', () => {
  const current = { prefix: 'TKT', includeYear: false, digits: 4, lastNumber: 408, periodYear: null, resetsYearly: false };
  const change = { prefix: 'TKT', includeYear: false, digits: 4, nextNumber: 409, resetsYearly: false };

  it('accepts a next number above the last one used', () => {
    expect(checkSequenceChange(current, change, 2026, null)).toEqual({});
  });

  it('refuses a next number at or below the last one used', () => {
    expect(checkSequenceChange(current, { ...change, nextNumber: 408 }, 2026, null).nextNumber).toContain('above 408');
  });

  it('refuses a prefix another record type uses', () => {
    expect(checkSequenceChange(current, { ...change, prefix: 'INV' }, 2026, 'Invoice').prefix).toBe('Invoice already uses INV.');
  });

  it('refuses starting again each year without the year in the number', () => {
    expect(checkSequenceChange(current, { ...change, resetsYearly: true, nextNumber: 1 }, 2026, null).resetsYearly).toBeTruthy();
  });

  it('refuses taking the year out of a sequence that has been restarting each year', () => {
    const yearly = { ...current, includeYear: true, resetsYearly: true, lastNumber: 3, periodYear: 2026 };
    expect(checkSequenceChange(yearly, { ...change, includeYear: false, nextNumber: 4 }, 2026, null).includeYear).toBeTruthy();
  });
});

describe('question order', () => {
  it('moves among active questions only and stays put at the ends', () => {
    expect(moveInList([1, 2, 3], 2, 'up')).toEqual([2, 1, 3]);
    expect(moveInList([1, 2, 3], 2, 'down')).toEqual([1, 3, 2]);
    expect(moveInList([1, 2, 3], 1, 'up')).toEqual([1, 2, 3]);
    expect(moveInList([1, 2, 3], 3, 'down')).toEqual([1, 2, 3]);
    expect(moveInList([1, 2, 3], 9, 'up')).toEqual([1, 2, 3]);
  });
});

describe('status lists keep exactly one default, which stays offered', () => {
  it('refuses switching off the default', () => {
    expect(checkStatusChange({ isDefault: true, isActive: true }, { isDefault: true, isActive: false })).toContain('stay offered');
  });

  it('refuses un-defaulting on its own', () => {
    expect(checkStatusChange({ isDefault: true, isActive: true }, { isDefault: false, isActive: true })).toContain('needs a default');
  });

  it('allows making another status the default, or switching off a non-default', () => {
    expect(checkStatusChange({ isDefault: false, isActive: true }, { isDefault: true, isActive: true })).toBeNull();
    expect(checkStatusChange({ isDefault: false, isActive: true }, { isDefault: false, isActive: false })).toBeNull();
  });
});

describe('input checks', () => {
  it('a choice question needs at least one option', () => {
    const result = questionCreate.safeParse({ text: 'Roof type', answerType: 'CHOICE', respondent: 'TECHNICIAN', choices: [] });
    expect(result.success).toBe(false);
    expect(result.error?.issues[0]?.path).toEqual(['choices']);
  });

  it('drops options from questions that are not choices, and duplicate options', () => {
    const text = questionCreate.parse({ text: 'Depth?', answerType: 'NUMBER', respondent: 'TECHNICIAN', choices: ['x'] });
    expect(text.choices).toEqual([]);
    const choice = questionCreate.parse({ text: 'Roof', answerType: 'CHOICE', respondent: 'CLIENT', choices: ['A', 'A', 'B'] });
    expect(choice.choices).toEqual(['A', 'B']);
  });

  it('codes are lowercase slugs', () => {
    expect(serviceTypeCreate.parse({ code: 'Borehole', name: 'Borehole' }).code).toBe('borehole');
    expect(serviceTypeCreate.safeParse({ code: 'bore hole', name: 'Borehole' }).success).toBe(false);
    expect(statusCreate.safeParse({ kind: 'TICKET', code: 'x', label: 'X' }).success).toBe(false);
  });

  it('company: legal name required, blanks stored as null, email checked', () => {
    expect(companyInput.safeParse({ legalName: '  ' }).success).toBe(false);
    expect(companyInput.parse({ legalName: 'A-1', phone: '  ' }).phone).toBeNull();
    expect(companyInput.safeParse({ legalName: 'A-1', email: 'not-an-email' }).success).toBe(false);
  });

  it('numbering prefixes are 2 to 6 capital letters or digits, starting with a letter', () => {
    const base = { includeYear: false, digits: 4, nextNumber: 1, resetsYearly: false };
    expect(numberingUpdate.parse({ ...base, prefix: 'tck' }).prefix).toBe('TCK');
    expect(numberingUpdate.parse({ ...base, prefix: 'a1' }).prefix).toBe('A1');
    expect(numberingUpdate.safeParse({ ...base, prefix: '1A' }).success).toBe(false);
    expect(numberingUpdate.safeParse({ ...base, prefix: 'A-1' }).success).toBe(false);
    expect(numberingUpdate.safeParse({ ...base, prefix: 'TOOLONGX' }).success).toBe(false);
  });
});
