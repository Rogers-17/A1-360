import { PERMISSIONS, type PermissionCode, type Scope } from './registry';

/** `{ code: [scope, ...] }` for one user, merged across all their roles. */
export type PermissionMap = Partial<Record<PermissionCode, Scope[]>>;

const CODES = new Set<string>(PERMISSIONS.map((p) => p.code));

export function isPermissionCode(value: string): value is PermissionCode {
  return CODES.has(value);
}

/**
 * Builds the map from role-permission rows. A code can appear at more than one
 * scope when two roles grant it differently (Palm Nova `permission_map`).
 */
export function buildPermissionMap(
  rows: ReadonlyArray<{ code: string; scope: Scope }>,
): PermissionMap {
  const map: PermissionMap = {};
  for (const { code, scope } of rows) {
    if (!isPermissionCode(code)) continue;
    const scopes = (map[code] ??= []);
    if (!scopes.includes(scope)) scopes.push(scope);
  }
  for (const scopes of Object.values(map)) scopes?.sort();
  return map;
}

/** Does the user hold this permission at any scope? */
export function can(map: PermissionMap, code: PermissionCode): boolean {
  return (map[code]?.length ?? 0) > 0;
}

/** Every scope the user holds for this code; empty when they don't hold it. */
export function scopesFor(map: PermissionMap, code: PermissionCode): Scope[] {
  return map[code] ?? [];
}

/** True when the user holds the code for everyone, not just a team or projects. */
export function canForAll(map: PermissionMap, code: PermissionCode): boolean {
  return scopesFor(map, code).includes('all');
}

/** True when the user holds at least one code in the list. */
export function canAny(map: PermissionMap, codes: ReadonlyArray<PermissionCode>): boolean {
  return codes.some((code) => can(map, code));
}
