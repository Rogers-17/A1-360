/**
 * Pure Settings rules, kept apart from the database so they are easy to test.
 */

export const TIME_ZONE = 'Africa/Monrovia';

/** The calendar year in Monrovia (UTC+0, no daylight saving). */
export function monroviaYear(now: Date): number {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: TIME_ZONE, year: 'numeric' }).format(now));
}

// ---------------------------------------------------------------------------
// Numbering
// ---------------------------------------------------------------------------

export const SEQUENCE_KEYS = [
  'ticket',
  'project',
  'field_job',
  'invoice',
  'quotation',
  'requisition',
  'expense',
  'leave',
  'staff',
] as const;
export type SequenceKey = (typeof SEQUENCE_KEYS)[number];

/** Day-one formats: Palm Nova's prefixes where it had them, the canvas's for the rest. Four digits unless said. */
export const SEQUENCE_DEFAULTS: ReadonlyArray<{ key: SequenceKey; label: string; prefix: string; digits?: 3 | 4 | 5 }> = [
  { key: 'ticket', label: 'Ticket', prefix: 'TKT' },
  { key: 'project', label: 'Project', prefix: 'PRJ' },
  { key: 'field_job', label: 'Field job', prefix: 'FJ' },
  { key: 'invoice', label: 'Invoice', prefix: 'INV' },
  { key: 'quotation', label: 'Quotation', prefix: 'QT' },
  { key: 'requisition', label: 'Requisition', prefix: 'REQ' },
  { key: 'expense', label: 'Expense', prefix: 'EXP' },
  { key: 'leave', label: 'Leave request', prefix: 'LV' },
  // Staff IDs are given on onboarding (SmartSchool's method; approved by Rogers, 31 Dec 2026).
  { key: 'staff', label: 'Staff ID', prefix: 'A1', digits: 3 },
];

export function isSequenceKey(value: string): value is SequenceKey {
  return (SEQUENCE_KEYS as readonly string[]).includes(value);
}

export type SequenceFormat = { prefix: string; includeYear: boolean; digits: number };

/** TKT-0001, or PO-2027-0001 when the year is in the number. */
export function formatNumber(format: SequenceFormat, n: number, year: number): string {
  return `${format.prefix}-${format.includeYear ? `${year}-` : ''}${String(n).padStart(format.digits, '0')}`;
}

/** The pattern shown in the table, e.g. TKT-0000 or PO-YYYY-0000. */
export function patternLabel(format: SequenceFormat): string {
  return `${format.prefix}-${format.includeYear ? 'YYYY-' : ''}${'0'.repeat(format.digits)}`;
}

export type SequenceState = SequenceFormat & { lastNumber: number; periodYear: number | null; resetsYearly: boolean };

/** The last number given out in the current period (0 when a yearly sequence has not started this year). */
export function lastUsedThisPeriod(seq: SequenceState, year: number): number {
  return seq.resetsYearly && seq.periodYear !== year ? 0 : seq.lastNumber;
}

export type SequenceChange = SequenceFormat & { nextNumber: number; resetsYearly: boolean };

/**
 * Checks a numbering change. Returns field messages; empty means it is safe.
 * The rule behind all of them: no number is ever given out twice.
 */
export function checkSequenceChange(
  current: SequenceState,
  change: SequenceChange,
  year: number,
  prefixUsedBy: string | null,
): Record<string, string> {
  const fields: Record<string, string> = {};
  if (prefixUsedBy) fields.prefix = `${prefixUsedBy} already uses ${change.prefix}.`;
  if (change.resetsYearly && !change.includeYear) {
    fields.resetsYearly =
      'Numbers that start again each year must include the year, or the same number would be given out twice.';
  } else if (current.resetsYearly && !change.includeYear) {
    fields.includeYear =
      'This sequence has been starting again each year, so taking the year out could repeat an old number. Keep the year in the number.';
  }
  // Moving from a yearly sequence to a running one continues after the highest number ever used.
  const last = change.resetsYearly ? lastUsedThisPeriod(current, year) : current.lastNumber;
  if (change.nextNumber <= last) {
    fields.nextNumber = `The next number must be above ${last}, the last one used.`;
  }
  return fields;
}

// ---------------------------------------------------------------------------
// Question order
// ---------------------------------------------------------------------------

/**
 * Moves one id up or down among active questions (already in display order)
 * and returns the new order. Palm Nova swapped with retired neighbours too, so
 * the buttons sometimes seemed to do nothing; retired questions are not in
 * this list at all.
 */
export function moveInList<T>(ids: readonly T[], id: T, direction: 'up' | 'down'): T[] {
  const order = [...ids];
  const index = order.indexOf(id);
  if (index < 0) return order;
  const other = direction === 'up' ? index - 1 : index + 1;
  if (other < 0 || other >= order.length) return order;
  [order[index], order[other]] = [order[other]!, order[index]!];
  return order;
}

// ---------------------------------------------------------------------------
// Status lists
// ---------------------------------------------------------------------------

export type StatusFlags = { isDefault: boolean; isActive: boolean };

/**
 * Every list keeps exactly one default, and the default stays offered. Making
 * another status the default is how the old default stops being one.
 * Returns an error message, or null when the change is allowed.
 */
export function checkStatusChange(current: StatusFlags, next: StatusFlags): string | null {
  if (next.isDefault && !next.isActive) {
    return 'The default status must stay offered. Make another status the default first.';
  }
  if (current.isDefault && !next.isDefault) {
    return 'Every list needs a default. Make another status the default instead.';
  }
  return null;
}
