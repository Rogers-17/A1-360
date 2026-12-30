# Who can do what: how A1 360 checks permissions

Every request is checked by the API. Hiding a menu item or button in the web app is only a convenience: a request
for something the user may not do gets 403 (or 404 for a record outside their scope), whatever screen it came from.

## Permissions, roles and scopes

- A **permission** is a code such as `view_employees` or `manage_users`. The full list (51) is in
  `packages/core/src/auth/registry.ts`, generated from Palm Nova's registry.
- A **role** grants a set of permissions. People can hold several roles; what they may do is the union.
- Each grant has a **scope**:

| Scope | Shown as | Covers |
|---|---|---|
| `all` | Everyone | every record |
| `team` | Own team | records about the people who report directly to me (one level) |
| `projects` | Own projects | records on projects I manage or work on (from P9) |

`all` covers the other two. A module that has no `team` or `projects` filter treats that scope as nothing, never as
everything.

## Checking a request (API)

1. `requireSession(deps)` – a valid, unexpired session on an active account. Sets `req.user`, with its permission map.
2. `requirePermission(code)` or `requirePermission([a, b])` – the user holds the code (any of them) at some scope.
   A refusal is written to the audit log as `access.refused`, with the path and the codes needed.
3. The service applies the **scope** to the records:
   - lists: `scopeWhere(map, code, { team, projects })` from `packages/core/src/auth/scope.ts` gives a Prisma `where`
     (`{}` for everyone, `null` when nothing is reachable, so the list is empty);
   - single records: look the record up **with** that `where` (`{ AND: [{ id }, where] }`) and answer 404 when it is
     not found, so a record outside your scope looks the same as one that does not exist.

Pass the actor to services with `actorOf(req)` (`apps/api/src/lib/params.ts`): user id, permission map, IP and browser
for the audit log.

## Rules that protect access itself

These live in `packages/core/src/services/people/` and are tested against a real database.

- **No escalation.** You can only grant a permission you hold yourself at the same or a wider scope
  (`missingGrants`), only give a role whose every grant you hold, and only reset the password of an account whose
  permissions you hold.
- **Administrators** are the people holding `manage_roles` for everyone (`isAdministrator`), whatever their role is
  called. The Admin role is found by its fixed key `admin`, so renaming it changes nothing.
- **Last administrator.** The last active administrator cannot be deactivated, demoted or have the permission taken
  from their role. The check runs inside the same transaction as the change.
- **Peer administrators.** One administrator cannot deactivate, reset, re-email or demote another. They can give up
  the role themselves first.
- **Yourself.** You cannot deactivate your own account, end your own employment or give yourself a temporary password.
- **Leavers.** Ending someone's employment closes their account and signs them out everywhere, in one transaction.

## Adding a new screen

1. Pick the permission code(s) from the registry. Don't invent new ones without updating the registry and seed.
2. API: `requireSession` + `requirePermission`, then scope the query in the service as above. Validate the body with
   Zod (`parseBody`), return the `{ error: { code, message, fields? } }` shape, and `audit()` every change.
3. Web: check `can(user.permissions, code)` in the page and show `ForbiddenView` when it fails; add the screen to
   `NAV_MODULES` (`packages/core/src/auth/navigation.ts`) with `built: true` only once it works.
4. Tests: 401 without a session, 403 without the code, 404 outside the scope, and the rule itself.

Changes to roles and their permissions need the CEO's written approval, named and dated, logged in the Decision
Register.
