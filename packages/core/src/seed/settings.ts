import type { AnswerType, PrismaClient, Respondent, StatusKind } from '../generated/prisma/client';
import { DEFAULT_COMPANY_NAME } from '../services/settings/company';
import { POLICY_DRAFTS } from '../settings/policy';
import { SEQUENCE_DEFAULTS } from '../settings/rules';

/**
 * Day-one configuration, after Palm Nova's seed_demo_data (configuration
 * part only). Runs in production too: tickets and projects can't work
 * without status lists. It only creates what is missing and never changes
 * a row someone has edited in Settings.
 */

const STATUSES: Record<StatusKind, ReadonlyArray<[code: string, label: string, isDefault: boolean, isTerminal: boolean]>> = {
  TICKET: [
    ['new', 'New', true, false],
    ['assigned', 'Assigned', false, false],
    ['in_progress', 'In progress', false, false],
    ['closed', 'Closed', false, true],
  ],
  PROJECT: [
    ['active', 'Active', true, false],
    ['on_hold', 'On hold', false, false],
    ['completed', 'Completed', false, true],
  ],
};

type Q = [text: string, answerType: AnswerType, respondent: Respondent, required: boolean, choices?: string[]];

// Palm Nova's question sets, written for A-1. Generators and CCTV are added in Settings.
const SERVICE_TYPES: ReadonlyArray<{ code: string; name: string; questions: Q[] }> = [
  {
    code: 'electrical_install',
    name: 'Electrical Installation',
    questions: [
      ['Is the distribution board accessible?', 'BOOLEAN', 'TECHNICIAN', true],
      ['Existing cable size (mm2)', 'NUMBER', 'TECHNICIAN', true],
      ['Condition of existing earthing', 'TEXT', 'TECHNICIAN', true],
      ['Photographs of the board taken?', 'BOOLEAN', 'TECHNICIAN', true],
      ['Any additional work requested on site?', 'LONG_TEXT', 'CLIENT', false],
      ['Client confirms access arrangements', 'BOOLEAN', 'CLIENT', true],
    ],
  },
  {
    code: 'solar_install',
    name: 'Solar Installation',
    questions: [
      ['Roof type', 'CHOICE', 'TECHNICIAN', true, ['Corrugated iron', 'Concrete tile', 'Flat concrete', 'Thatch']],
      ['Usable roof area (m2)', 'NUMBER', 'TECHNICIAN', true],
      ['Shading observed during the visit', 'LONG_TEXT', 'TECHNICIAN', true],
      ['Inverter location agreed', 'TEXT', 'TECHNICIAN', true],
      ['Average monthly electricity spend', 'NUMBER', 'CLIENT', false],
      ["Client's priority: backup or savings?", 'CHOICE', 'CLIENT', true, ['Backup', 'Savings', 'Both']],
    ],
  },
  {
    code: 'maintenance',
    name: 'Maintenance & Service Call',
    questions: [
      ['Fault reported by the client', 'LONG_TEXT', 'CLIENT', true],
      ['Fault found on inspection', 'LONG_TEXT', 'TECHNICIAN', true],
      ['Parts required', 'TEXT', 'TECHNICIAN', false],
      ['Is the installation safe to leave energised?', 'BOOLEAN', 'TECHNICIAN', true],
    ],
  },
];

export type SettingsSeedReport = {
  company: boolean;
  statuses: number;
  serviceTypes: number;
  questions: number;
  policies: number;
  sequences: number;
};

export async function seedSettings(db: PrismaClient): Promise<SettingsSeedReport> {
  const report: SettingsSeedReport = { company: false, statuses: 0, serviceTypes: 0, questions: 0, policies: 0, sequences: 0 };

  if (!(await db.companyDetail.findUnique({ where: { id: 1 } }))) {
    await db.companyDetail.create({ data: { id: 1, legalName: DEFAULT_COMPANY_NAME } });
    report.company = true;
  }

  for (const [kind, rows] of Object.entries(STATUSES) as [StatusKind, (typeof STATUSES)[StatusKind]][]) {
    const existing = await db.statusOption.findMany({ where: { kind }, select: { code: true, isDefault: true } });
    const codes = new Set(existing.map((r) => r.code));
    const listHasDefault = existing.some((r) => r.isDefault);
    const data = rows
      .map(([code, label, isDefault, isTerminal], i) => ({
        kind,
        code,
        label,
        position: i + 1,
        isDefault: isDefault && !listHasDefault,
        isTerminal,
      }))
      .filter((r) => !codes.has(r.code));
    if (data.length > 0) report.statuses += (await db.statusOption.createMany({ data, skipDuplicates: true })).count;
  }

  for (const [i, type] of SERVICE_TYPES.entries()) {
    if (await db.serviceType.findUnique({ where: { code: type.code } })) continue;
    // Questions are added only with a new service type, so a retired question is never brought back.
    await db.serviceType.create({
      data: {
        code: type.code,
        name: type.name,
        position: i + 1,
        questions: {
          create: type.questions.map(([text, answerType, respondent, isRequired, choices], position) => ({
            text,
            answerType,
            respondent,
            isRequired,
            choices: choices ?? [],
            position: position + 1,
          })),
        },
      },
    });
    report.serviceTypes++;
    report.questions += type.questions.length;
  }

  for (const draft of POLICY_DRAFTS) {
    if (await db.policySetting.findUnique({ where: { key: draft.key } })) continue;
    await db.policySetting.create({ data: { key: draft.key, value: draft.value, isDraft: true } });
    report.policies++;
  }

  for (const seq of SEQUENCE_DEFAULTS) {
    if (await db.numberSequence.findUnique({ where: { key: seq.key } })) continue;
    const prefixTaken = await db.numberSequence.findUnique({ where: { prefix: seq.prefix } });
    if (prefixTaken) {
      console.warn(`[seed] numbering for ${seq.label} not created: prefix ${seq.prefix} is used by ${prefixTaken.label}`);
      continue;
    }
    // Staff IDs continue after the highest one already typed in this format, so live data carries on cleanly.
    const lastNumber = seq.key === 'staff' ? await highestStaffNumber(db, seq.prefix) : 0;
    await db.numberSequence.create({ data: { key: seq.key, label: seq.label, prefix: seq.prefix, digits: seq.digits ?? 4, lastNumber } });
    report.sequences++;
  }

  return report;
}

/** The highest number among staff IDs like A1-007 (0 when there are none). */
async function highestStaffNumber(db: PrismaClient, prefix: string): Promise<number> {
  const pattern = new RegExp(`^${prefix}-(\\d{1,8})$`);
  const rows = await db.employee.findMany({ where: { staffId: { startsWith: `${prefix}-` } }, select: { staffId: true } });
  return rows.reduce((max, r) => Math.max(max, Number(pattern.exec(r.staffId)?.[1] ?? 0)), 0);
}
