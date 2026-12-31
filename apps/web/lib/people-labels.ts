import { formatDate } from './format';

/** Display labels for the staff record's fixed lists (the API stores the keys). */
export const CONTRACT_LABELS: Record<string, string> = {
  permanent: 'Permanent',
  fixed_term: 'Fixed term',
  probation: 'Probation',
  casual: 'Casual',
  intern: 'Intern',
  consultant: 'Consultant',
};

/** Staff list status (canvas HR): label and badge colour. */
export const EMPLOYMENT_STATUS: Record<'active' | 'probation' | 'left', { label: string; tone: string }> = {
  active: { label: 'Active', tone: 'b-success' },
  probation: { label: 'Probation', tone: 'b-warning' },
  left: { label: 'Left', tone: '' },
};

export const GENDER_LABELS: Record<string, string> = { female: 'Female', male: 'Male' };

export const MARITAL_LABELS: Record<string, string> = {
  single: 'Single',
  married: 'Married',
  divorced: 'Divorced',
  widowed: 'Widowed',
};

export const DOCUMENT_LABELS: Record<string, string> = {
  cv: 'CV',
  id_document: 'ID card or passport',
  contract: 'Contract',
  appointment_letter: 'Appointment letter',
  certificate: 'Certificate',
  resignation_letter: 'Resignation letter',
  other: 'Other',
};

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/**
 * The contract badge on the staff record: "Fixed term · ends 31 May 2027",
 * amber within 60 days of the end, red once it has passed.
 */
export function contractBadge(
  c: { contractType: string; contractEndsOn: string | null; probationEndsOn: string | null },
  today: string,
): { label: string; tone: '' | 'b-warning' | 'b-danger' } {
  const label = CONTRACT_LABELS[c.contractType] ?? c.contractType;
  const end = c.contractType === 'probation' ? (c.probationEndsOn ?? c.contractEndsOn) : c.contractEndsOn;
  if (!end) return { label, tone: '' };
  const left = daysBetween(today, end);
  if (left < 0) return { label: `${label} · ended ${formatDate(end)}`, tone: 'b-danger' };
  return { label: `${label} · ends ${formatDate(end)}`, tone: left <= 60 ? 'b-warning' : '' };
}

export const formatBytes = (n: number) => (n >= 1024 * 1024 ? `${(n / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
