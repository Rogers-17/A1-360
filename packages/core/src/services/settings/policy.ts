import type { PrismaClient } from '../../generated/prisma/client';
import { audit } from '../../audit';
import {
  checkPolicyValue,
  isPolicyKey,
  latenessPolicy,
  POLICIES,
  POLICY_KEYS,
  type LatenessPolicy,
  type PolicyGroup,
  type PolicyKey,
} from '../../settings/policy';
import type { PolicyInput } from '../../settings/schemas';
import { invalid, type Actor } from '../errors';

const GROUP_LABELS: Partial<Record<PolicyGroup, string>> = {
  attendance: 'Attendance',
  working_week: 'Working week',
  approvals: 'Approvals',
  people: 'Staff records',
};

export type PolicyItemView = {
  key: PolicyKey;
  label: string;
  description: string;
  value: string | null;
  choices: { value: string; label: string }[] | null;
  isDraft: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
};

export type PolicyView = {
  groups: { key: PolicyGroup; label: string; items: PolicyItemView[] }[];
  lateness: LatenessPolicy;
};

/** Every stored policy value by key (a key with no row is not set). */
export async function policyValues(db: PrismaClient): Promise<Partial<Record<PolicyKey, string | null>>> {
  const rows = await db.policySetting.findMany({ select: { key: true, value: true } });
  const out: Partial<Record<PolicyKey, string | null>> = {};
  for (const row of rows) if (isPolicyKey(row.key)) out[row.key] = row.value;
  return out;
}

/** The values on the Policy screen, grouped, plus what the late rule currently means. */
export async function getPolicy(db: PrismaClient): Promise<PolicyView> {
  const rows = new Map(
    (await db.policySetting.findMany({ include: { updatedBy: { select: { name: true } } } })).map((r) => [r.key, r]),
  );
  const groups: PolicyView['groups'] = [];
  for (const key of POLICY_KEYS) {
    const def = POLICIES[key];
    if (!def.onPolicyScreen) continue;
    let group = groups.find((g) => g.key === def.group);
    if (!group) {
      group = { key: def.group, label: GROUP_LABELS[def.group] ?? def.group, items: [] };
      groups.push(group);
    }
    const row = rows.get(key);
    group.items.push({
      key,
      label: def.label,
      description: def.description,
      value: row?.value ?? null,
      choices: def.choices ? [...def.choices] : null,
      isDraft: row?.isDraft ?? false,
      updatedBy: row && !row.isDraft ? (row.updatedBy?.name ?? null) : null,
      updatedAt: row && !row.isDraft ? row.updatedAt.toISOString() : null,
    });
  }
  const start = rows.get('attendance_workday_start')?.value;
  const grace = rows.get('attendance_late_after_minutes')?.value;
  return { groups, lateness: latenessPolicy(start, grace) };
}

/**
 * Saves the values sent (only the ones the person changed or confirmed).
 * Every value is checked first; one bad value refuses the whole save.
 * A draft sent back unchanged is confirmed: its Draft badge clears.
 * One audit entry per value that changed or was confirmed.
 */
export async function updatePolicy(
  db: PrismaClient,
  actor: Actor,
  input: PolicyInput,
): Promise<{ changed: PolicyKey[]; confirmed: PolicyKey[] }> {
  const fields: Record<string, string> = {};
  const wanted = new Map<PolicyKey, string>();
  for (const [key, raw] of Object.entries(input.values)) {
    if (!isPolicyKey(key) || !POLICIES[key].onPolicyScreen) {
      fields[`values.${key}`] = 'This setting can’t be changed here.';
      continue;
    }
    const checked = checkPolicyValue(key, raw);
    if (checked.ok) wanted.set(key, checked.value);
    else fields[`values.${key}`] = checked.message;
  }
  if (Object.keys(fields).length > 0) throw invalid(fields);
  if (wanted.size === 0) throw invalid({ _: 'Change a value first.' }, 'Change a value first.');

  const current = new Map(
    (await db.policySetting.findMany({ where: { key: { in: [...wanted.keys()] } } })).map((r) => [r.key, r]),
  );
  const changed: PolicyKey[] = [];
  const confirmed: PolicyKey[] = [];
  for (const [key, value] of wanted) {
    const row = current.get(key);
    if (row?.value === value && !row.isDraft) continue;
    (row?.value === value ? confirmed : changed).push(key);
  }

  const keys = [...changed, ...confirmed];
  await db.$transaction(
    keys.map((key) =>
      db.policySetting.upsert({
        where: { key },
        create: { key, value: wanted.get(key)!, isDraft: false, updatedById: actor.userId },
        update: { value: wanted.get(key)!, isDraft: false, updatedById: actor.userId },
      }),
    ),
  );

  for (const key of keys) {
    const before = current.get(key)?.value ?? null;
    const after = wanted.get(key)!;
    const label = POLICIES[key].label;
    await audit(db, {
      action: 'policy.changed',
      actorId: actor.userId,
      targetType: 'policy',
      targetId: key,
      summary: confirmed.includes(key)
        ? `Confirmed policy "${label}": ${after}. Reason: ${input.reason}`
        : `Changed policy "${label}" from ${before ?? 'not set'} to ${after}. Reason: ${input.reason}`,
      ipAddress: actor.ipAddress,
      userAgent: actor.userAgent,
      details: { before: { [key]: before }, after: { [key]: after }, reason: input.reason },
    });
  }
  return { changed, confirmed };
}
