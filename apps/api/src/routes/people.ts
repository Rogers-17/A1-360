import { Router } from 'express';
import { accountCreate, departmentCreate, departmentUpdate, employeeFields, employeeListQuery, reasonInput, roleInput } from '@a1/core/people';
import {
  createAccount,
  createDepartment,
  createRole,
  endEmployment,
  getDepartment,
  getEmployee,
  getRole,
  listDepartments,
  listEmployees,
  listRoles,
  peopleOptions,
  permissionGroups,
  reinstateEmployee,
  updateDepartment,
  updateEmployee,
  updateRole,
} from '@a1/core/services';
import type { AppDeps } from '../deps';
import { HttpError } from '../lib/http-error';
import { actorOf, idParam, parseQuery } from '../lib/params';
import { parseBody } from '../lib/validate';
import { requirePermission, requireSession } from '../middleware/session';
import { createdBody, sendAccountCreated } from './users';

/**
 * Roles (Settings), the staff register and departments (HR), and the choices
 * the account forms need. Scoped reads and writes are filtered in the
 * services; these routes check the permission code first.
 */
export function peopleRoutes(deps: AppDeps): Router {
  const router = Router();
  // Only this router's own paths, so an unknown /api/v1 path stays a 404.
  router.use(['/permissions', '/roles', '/people/options', '/employees', '/departments'], requireSession(deps));

  // Roles: manage_roles ------------------------------------------------------
  router.get('/permissions', requirePermission('manage_roles'), (_req, res) => {
    res.json({ groups: permissionGroups() });
  });
  router.get('/roles', requirePermission('manage_roles'), async (_req, res) => {
    res.json({ roles: await listRoles(deps.db) });
  });
  router.post('/roles', requirePermission('manage_roles'), async (req, res) => {
    res.status(201).json({ role: await createRole(deps.db, actorOf(req), parseBody(roleInput, req.body)) });
  });
  router.get('/roles/:id', requirePermission('manage_roles'), async (req, res) => {
    res.json({ role: await getRole(deps.db, idParam(req)) });
  });
  router.patch('/roles/:id', requirePermission('manage_roles'), async (req, res) => {
    res.json({ role: await updateRole(deps.db, actorOf(req), idParam(req), parseBody(roleInput, req.body)) });
  });

  // Choices for the account and employee forms --------------------------------
  router.get('/people/options', requirePermission(['manage_users', 'manage_employees']), async (req, res) => {
    res.json(await peopleOptions(deps.db, actorOf(req)));
  });

  // Staff register: view_employees / manage_employees (scoped) ----------------
  router.get('/employees', requirePermission('view_employees'), async (req, res) => {
    res.json(await listEmployees(deps.db, actorOf(req), parseQuery(employeeListQuery, req.query)));
  });
  router.post('/employees', requirePermission('manage_employees'), async (req, res) => {
    const input = parseBody(accountCreate, req.body);
    if (!input.employee) {
      throw new HttpError(400, 'invalid_input', 'Please check the highlighted fields.', {
        'employee.staffId': 'A staff ID is what the register is keyed on, so somebody on it needs one.',
      });
    }
    const account = await createAccount(deps.db, actorOf(req), input);
    await sendAccountCreated(deps, account, req.user!.name);
    res.status(201).json(createdBody(account));
  });
  router.get('/employees/:id', requirePermission('view_employees'), async (req, res) => {
    res.json({ employee: await getEmployee(deps.db, actorOf(req), idParam(req)) });
  });
  router.patch('/employees/:id', requirePermission('manage_employees'), async (req, res) => {
    const id = idParam(req);
    await updateEmployee(deps.db, actorOf(req), id, parseBody(employeeFields, req.body));
    res.json({ employee: await getEmployee(deps.db, actorOf(req), id) });
  });
  router.post('/employees/:id/end', requirePermission('manage_employees'), async (req, res) => {
    const id = idParam(req);
    await endEmployment(deps.db, actorOf(req), id, parseBody(reasonInput, req.body).reason, deps.now());
    res.json({ employee: await getEmployee(deps.db, actorOf(req), id) });
  });
  router.post('/employees/:id/reinstate', requirePermission('manage_employees'), async (req, res) => {
    const id = idParam(req);
    await reinstateEmployee(deps.db, actorOf(req), id, parseBody(reasonInput, req.body).reason);
    res.json({ employee: await getEmployee(deps.db, actorOf(req), id) });
  });

  // Departments ----------------------------------------------------------------
  router.get('/departments', requirePermission(['view_employees', 'manage_employees']), async (_req, res) => {
    res.json({ departments: await listDepartments(deps.db) });
  });
  router.post('/departments', requirePermission('manage_employees'), async (req, res) => {
    res.status(201).json({ department: await createDepartment(deps.db, actorOf(req), parseBody(departmentCreate, req.body)) });
  });
  router.get('/departments/:id', requirePermission('manage_employees'), async (req, res) => {
    res.json({ department: await getDepartment(deps.db, idParam(req)) });
  });
  router.patch('/departments/:id', requirePermission('manage_employees'), async (req, res) => {
    res.json({ department: await updateDepartment(deps.db, actorOf(req), idParam(req), parseBody(departmentUpdate, req.body)) });
  });

  return router;
}
