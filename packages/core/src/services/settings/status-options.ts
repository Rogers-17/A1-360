import type { PrismaClient, StatusKind } from '../../generated/prisma/client';
import { audit, diffFields } from '../../audit';
import { checkStatusChange } from '../../settings/rules';
import type { StatusCreate, StatusUpdate } from '../../settings/schemas';
import { conflict, invalid, notFound, type Actor } from '../errors';

export type StatusView = {
  id: number;
  kind: StatusKind;
  code: string;
  label: string;
  position: number;
  isDefault: boolean;
  isTerminal: boolean;
  isActive: boolean;
};

const KIND_LABELS: Record<StatusKind, string> = { TICKET: 'Ticket statuses', PROJECT: 'Project statuses' };

const view = (r: StatusView): StatusView => ({
  id: r.id,
  kind: r.kind,
  code: r.code,
  label: r.label,
  position: r.position,
  isDefault: r.isDefault,
  isTerminal: r.isTerminal,
  isActive: r.isActive,
});

/** Both lists, grouped by kind (a third kind would need no screen change). */
export async function listStatusOptions(db: PrismaClient) {
  const rows = await db.statusOption.findMany({ orderBy: [{ kind: 'asc' }, { position: 'asc' }, { id: 'asc' }] });
  return {
    groups: (Object.keys(KIND_LABELS) as StatusKind[]).map((kind) => ({
      kind,
      label: KIND_LABELS[kind],
      rows: rows.filter((r) => r.kind === kind).map(view),
    })),
  };
}

export async function getStatusOption(db: PrismaClient, id: number): Promise<StatusView> {
  const row = await db.statusOption.findUnique({ where: { id } });
  if (!row) throw notFound('That status does not exist.');
  return view(row);
}

/** Where new records of this kind start: the active default, else the first active status (Palm Nova's default_for). */
export async function defaultStatusFor(db: PrismaClient, kind: StatusKind): Promise<StatusView | null> {
  const row = await db.statusOption.findFirst({
    where: { kind, isActive: true },
    orderBy: [{ isDefault: 'desc' }, { position: 'asc' }, { id: 'asc' }],
  });
  return row ? view(row) : null;
}

export async function createStatusOption(db: PrismaClient, actor: Actor, input: StatusCreate): Promise<StatusView> {
  const taken = await db.statusOption.findUnique({ where: { kind_code: { kind: input.kind, code: input.code } } });
  if (taken) throw invalid({ code: `This list already has a status with the code ${input.code} (${taken.label}).` });
  const last = await db.statusOption.aggregate({ where: { kind: input.kind }, _max: { position: true } });

  const row = await db.$transaction(async (tx) => {
    // A list with no default yet gets this one, so every list always has a default.
    const hasDefault = (await tx.statusOption.count({ where: { kind: input.kind, isDefault: true } })) > 0;
    const isDefault = input.isDefault || !hasDefault;
    if (isDefault) await tx.statusOption.updateMany({ where: { kind: input.kind, isDefault: true }, data: { isDefault: false } });
    return tx.statusOption.create({
      data: {
        kind: input.kind,
        code: input.code,
        label: input.label,
        position: input.position ?? (last._max.position ?? 0) + 1,
        isDefault,
        isTerminal: input.isTerminal,
      },
    });
  });
  await audit(db, {
    action: 'status.created',
    actorId: actor.userId,
    targetType: 'status_option',
    targetId: String(row.id),
    summary: `Added ${row.kind.toLowerCase()} status "${row.label}" (${row.code})${row.isDefault ? ', now the default' : ''}`,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    details: { after: { kind: row.kind, code: row.code, label: row.label, isDefault: row.isDefault, isTerminal: row.isTerminal } },
  });
  return view(row);
}

/**
 * Label, position, default, closed and offered. Making a status the default
 * clears the old default in the same transaction; the default can't be
 * switched off or un-defaulted on its own.
 */
export async function updateStatusOption(
  db: PrismaClient,
  actor: Actor,
  id: number,
  input: StatusUpdate,
): Promise<StatusView> {
  const current = await db.statusOption.findUnique({ where: { id } });
  if (!current) throw notFound('That status does not exist.');
  const problem = checkStatusChange(current, input);
  if (problem) throw conflict(problem);

  const next = { ...input, position: input.position ?? current.position };
  const { before, after, changed } = diffFields(
    {
      label: current.label,
      position: current.position,
      isDefault: current.isDefault,
      isTerminal: current.isTerminal,
      isActive: current.isActive,
    },
    next,
  );
  if (changed.length === 0) return view(current);

  const row = await db.$transaction(async (tx) => {
    if (input.isDefault && !current.isDefault) {
      await tx.statusOption.updateMany({ where: { kind: current.kind, isDefault: true }, data: { isDefault: false } });
    }
    return tx.statusOption.update({
      where: { id },
      data: {
        ...next,
        ...(current.isActive && !input.isActive ? { deactivatedAt: new Date(), deactivatedById: actor.userId } : {}),
        ...(!current.isActive && input.isActive ? { deactivatedAt: null, deactivatedById: null } : {}),
      },
    });
  });
  await audit(db, {
    action: 'status.updated',
    actorId: actor.userId,
    targetType: 'status_option',
    targetId: String(id),
    summary: `Changed ${current.kind.toLowerCase()} status "${row.label}": ${changed.join(', ')}`,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    details: { before, after },
  });
  return view(row);
}
