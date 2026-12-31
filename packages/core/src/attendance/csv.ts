/**
 * The month export. The header is Palm Nova's column contract, word for word
 * (payroll reads it), so it must not change.
 */
export const MONTH_CSV_HEADER = [
  'staff_id',
  'surname',
  'first_name',
  'department',
  'days_present',
  'days_absent',
  'late_arrivals',
  'days_on_leave_paid',
  'days_on_leave_unpaid',
  'worked_while_on_leave',
  'total_hours',
  'corrections',
] as const;

/** The daily register: one row per person per day, with times (HR's own export; not Palm Nova's contract). */
export const REGISTER_CSV_HEADER = [
  'staff_id',
  'name',
  'department',
  'date',
  'status',
  'first_in',
  'last_out',
  'hours',
  'late',
  'left_early',
  'half_day',
  'corrections',
] as const;

/**
 * One cell. Quoted when it holds a comma, quote or line break; a leading
 * = + - @ (or tab / carriage return) gets an apostrophe so a spreadsheet
 * shows it as text instead of running it as a formula (Palm Nova didn't).
 */
export function csvCell(value: string | number): string {
  let text = String(value);
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

export const csvLine = (cells: ReadonlyArray<string | number>) => cells.map(csvCell).join(',');

/** "Mary Ann Kollie" → surname "Kollie", first name "Mary Ann". */
export function splitName(name: string): { surname: string; firstName: string } {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { surname: parts[0] ?? '', firstName: '' };
  return { surname: parts[parts.length - 1]!, firstName: parts.slice(0, -1).join(' ') };
}
