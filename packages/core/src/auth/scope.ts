import { canForAll, scopesFor, type PermissionMap } from './permissions';
import type { PermissionCode, Scope } from './registry';

/**
 * Record-level access (Palm Nova's `apply_scope`), for every module.
 *
 * A permission is held at one or more scopes:
 *  - `all`: every record;
 *  - `team`: records about the people who report directly to me;
 *  - `projects`: records on projects I manage or work on.
 *
 * `scopeWhere` turns that into a Prisma `where`. A scope the module gave no
 * filter for adds nothing (never everything), and a user who doesn't hold the
 * code gets `null`: the caller returns an empty list or 403.
 *
 * Detail pages look the record up WITH the scope (`{ AND: [{ id }, where] }`)
 * and answer 404 when it isn't found, so a record outside your scope looks
 * the same as one that doesn't exist.
 */
export type ScopeFilters<W> = { team?: W; projects?: W };

export function scopeWhere<W extends object>(
  map: PermissionMap,
  code: PermissionCode,
  filters: ScopeFilters<W>,
): W | null {
  const scopes = scopesFor(map, code);
  if (scopes.length === 0) return null;
  if (scopes.includes('all')) return {} as W;
  const parts: W[] = [];
  if (scopes.includes('team') && filters.team) parts.push(filters.team);
  if (scopes.includes('projects') && filters.projects) parts.push(filters.projects);
  if (parts.length === 0) return null;
  return parts.length === 1 ? parts[0]! : ({ OR: parts } as unknown as W);
}

/**
 * "My team" on the Employee table: the people whose supervisor is me (direct
 * reports only, one level, not me). Other modules nest it under their link to
 * the employee, e.g. `{ employee: employeeTeamFilter(userId) }`.
 */
export const employeeTeamFilter = (userId: string) => ({ supervisor: { userId } });

/** Does holding `held` cover granting `wanted`? `all` covers everything; team and projects only themselves. */
export function coversScope(held: ReadonlyArray<Scope>, wanted: Scope): boolean {
  return held.includes('all') || held.includes(wanted);
}

export type Grant = { code: PermissionCode; scope: Scope };

/** The grants in the list that `actor` couldn't give away (code missing, or held at a narrower scope). */
export function missingGrants(actor: PermissionMap, grants: ReadonlyArray<Grant>): Grant[] {
  return grants.filter((g) => !coversScope(scopesFor(actor, g.code), g.scope));
}

/**
 * An administrator holds `manage_roles` for everyone. This, not the role's
 * name, is what the last-administrator and peer-administrator rules protect.
 */
export const isAdministrator = (map: PermissionMap) => canForAll(map, 'manage_roles');
