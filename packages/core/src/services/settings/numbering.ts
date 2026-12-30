import type { PrismaClient } from '../../generated/prisma/client';
import { audit, diffFields } from '../../audit';
import {
  checkSequenceChange,
  formatNumber,
  lastUsedThisPeriod,
  monroviaYear,
  patternLabel,
  type SequenceKey,
} from '../../settings/rules';
import type { NumberingUpdate } from '../../settings/schemas';
import { invalid, notFound, type Actor } from '../errors';

export type SequenceView = {
  key: string;
  label: string;
  prefix: string;
  includeYear: boolean;
  digits: number;
  resetsYearly: boolean;
  lastNumber: number;
  next: number;
  pattern: string;
  preview: string;
  updatedBy: string | null;
  updatedAt: string;
};

type Row = {
  key: string;
  label: string;
  prefix: string;
  includeYear: boolean;
  digits: number;
  lastNumber: number;
  periodYear: number | null;
  resetsYearly: boolean;
  updatedAt: Date;
  updatedBy: { name: string } | null;
};

function view(row: Row, year: number): SequenceView {
  const last = lastUsedThisPeriod(row, year);
  return {
    key: row.key,
    label: row.label,
    prefix: row.prefix,
    includeYear: row.includeYear,
    digits: row.digits,
    resetsYearly: row.resetsYearly,
    lastNumber: last,
    next: last + 1,
    pattern: patternLabel(row),
    preview: formatNumber(row, last + 1, year),
    updatedBy: row.updatedBy?.name ?? null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

const withUser = { updatedBy: { select: { name: true } } } as const;

export async function listSequences(db: PrismaClient, now: Date): Promise<SequenceView[]> {
  const year = monroviaYear(now);
  const rows = await db.numberSequence.findMany({ include: withUser });
  const order = ['ticket', 'project', 'field_job', 'quotation', 'invoice', 'requisition', 'expense', 'leave'];
  return rows
    .sort((a, b) => (order.indexOf(a.key) + 1 || 99) - (order.indexOf(b.key) + 1 || 99))
    .map((r) => view(r, year));
}

/** Changes a format. Refused when it could ever give out the same number twice. */
export async function updateSequence(
  db: PrismaClient,
  actor: Actor,
  key: string,
  input: NumberingUpdate,
  now: Date,
): Promise<SequenceView> {
  const year = monroviaYear(now);
  const current = await db.numberSequence.findUnique({ where: { key }, include: withUser });
  if (!current) throw notFound('That record type does not exist.');
  const other = await db.numberSequence.findFirst({
    where: { prefix: input.prefix, key: { not: key } },
    select: { label: true },
  });
  const fields = checkSequenceChange(current, input, year, other?.label ?? null);
  if (Object.keys(fields).length > 0) throw invalid(fields);

  const before = view(current, year);
  const { changed, before: b, after: a } = diffFields(
    { prefix: before.prefix, includeYear: before.includeYear, digits: before.digits, next: before.next, resetsYearly: before.resetsYearly },
    { prefix: input.prefix, includeYear: input.includeYear, digits: input.digits, next: input.nextNumber, resetsYearly: input.resetsYearly },
  );
  if (changed.length === 0) return before;

  const row = await db.numberSequence.update({
    where: { key },
    data: {
      prefix: input.prefix,
      includeYear: input.includeYear,
      digits: input.digits,
      resetsYearly: input.resetsYearly,
      lastNumber: input.nextNumber - 1,
      periodYear: input.resetsYearly ? year : null,
      updatedById: actor.userId,
    },
    include: withUser,
  });
  const after = view(row, year);
  await audit(db, {
    action: 'numbering.changed',
    actorId: actor.userId,
    targetType: 'number_sequence',
    targetId: key,
    summary: `Changed ${current.label} numbering: next number will be ${after.preview}`,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    details: { before: b, after: a },
  });
  return after;
}

/**
 * Gives out the next number for a record type, e.g. TKT-0042.
 * The increment is one atomic UPDATE, so two people saving in the same second
 * never get the same number. Numbers are never reused, even when a record is voided.
 * Call it inside the transaction that creates the record when possible.
 */
export async function nextNumber(db: PrismaClient, key: SequenceKey, now: Date = new Date()): Promise<string> {
  const year = monroviaYear(now);
  return db.$transaction(async (tx) => {
    const seq = await tx.numberSequence.findUnique({ where: { key } });
    if (!seq) throw new Error(`Number sequence "${key}" is missing: run npm run db:seed`);
    if (seq.resetsYearly && seq.periodYear !== year) {
      // Only the first caller in a new year resets; the others then match nothing.
      await tx.numberSequence.updateMany({
        where: { key, periodYear: seq.periodYear },
        data: { lastNumber: 0, periodYear: year },
      });
    }
    const updated = await tx.numberSequence.update({ where: { key }, data: { lastNumber: { increment: 1 } } });
    return formatNumber(updated, updated.lastNumber, year);
  });
}
