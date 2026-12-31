import path from 'node:path';
import express, { Router } from 'express';
import {
  accountCreate,
  departmentCreate,
  departmentUpdate,
  documentUploadQuery,
  employeeContract,
  employeeFields,
  employeeListQuery,
  employeePay,
  reasonInput,
  roleInput,
} from '@a1/core/people';
import {
  addDocument,
  DOCUMENT_MAX_BYTES,
  documentFile,
  getEmployeePay,
  listDocuments,
  removeDocument,
  updateEmployeeContract,
  updateEmployeePay,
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
  getStaffCard,
  reissueStaffCard,
} from '@a1/core/services';
import type { AppDeps } from '../deps';
import { HttpError, notFound } from '../lib/http-error';
import { actorOf, idParam, parseQuery } from '../lib/params';
import { parseBody } from '../lib/validate';
import { requirePermission, requireSession } from '../middleware/session';
import { createdBody, sendAccountCreated } from './users';

/**
 * Roles (Settings), the staff register and departments (HR), and the choices
 * the account forms need. Scoped reads and writes are filtered in the
 * services; these routes check the permission code first.
 */
const DOCUMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'application/octet-stream'];

export function peopleRoutes(deps: AppDeps): Router {
  const router = Router();
  const uploadsDir = path.resolve(deps.env.UPLOADS_DIR);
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
        employee: 'Fill in the staff-register details.',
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

  // Staff ID card (P3d): own card, or manage_attendance_codes (the service answers 404 otherwise).
  router.get('/employees/:id/staff-card', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ card: await getStaffCard(deps.db, actorOf(req), idParam(req), deps.env.ATTENDANCE_QR_SECRET) });
  });
  router.post('/employees/:id/staff-card/reissue', requirePermission('manage_attendance_codes'), async (req, res) => {
    const id = idParam(req);
    await reissueStaffCard(deps.db, actorOf(req), id, parseBody(reasonInput, req.body).reason);
    res.json({ card: await getStaffCard(deps.db, actorOf(req), id, deps.env.ATTENDANCE_QR_SECRET) });
  });

  // Employment terms, pay and documents (P3) ----------------------------------
  router.patch('/employees/:id/contract', requirePermission('manage_employees'), async (req, res) => {
    const id = idParam(req);
    await updateEmployeeContract(deps.db, actorOf(req), id, parseBody(employeeContract, req.body));
    res.json({ employee: await getEmployee(deps.db, actorOf(req), id) });
  });
  // Pay: the service also requires manage_employees for everyone (404 otherwise).
  router.get('/employees/:id/pay', requirePermission('manage_employees'), async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ pay: await getEmployeePay(deps.db, actorOf(req), idParam(req)) });
  });
  router.put('/employees/:id/pay', requirePermission('manage_employees'), async (req, res) => {
    const id = idParam(req);
    const changed = await updateEmployeePay(deps.db, actorOf(req), id, parseBody(employeePay, req.body));
    res.set('Cache-Control', 'no-store');
    res.json({ changed, pay: await getEmployeePay(deps.db, actorOf(req), id) });
  });
  // Documents: who may see or add which is worked out per record in the service
  // (HR, the person, their supervisor), so these need only a session.
  router.get('/employees/:id/documents', async (req, res) => {
    res.json(await listDocuments(deps.db, actorOf(req), idParam(req)));
  });
  router.post('/employees/:id/documents', express.raw({ type: DOCUMENT_TYPES, limit: DOCUMENT_MAX_BYTES }), async (req, res) => {
    const id = idParam(req);
    const query = parseQuery(documentUploadQuery, req.query);
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new HttpError(400, 'invalid_document', 'Choose a PDF, JPEG or PNG file to upload.');
    }
    res.status(201).json({ document: await addDocument(deps.db, actorOf(req), id, query, req.body, uploadsDir) });
  });
  router.get('/employees/:id/documents/:docId/file', async (req, res) => {
    const found = await documentFile(deps.db, actorOf(req), idParam(req), idParam(req, 'docId'));
    res.attachment(found.downloadName);
    res.sendFile(
      found.key,
      { root: uploadsDir, dotfiles: 'deny', headers: { 'Content-Type': found.mimeType, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' } },
      (error) => {
        if (error && !res.headersSent) res.status(404).json(notFound('No such document.').toBody());
      },
    );
  });
  router.delete('/employees/:id/documents/:docId', requirePermission('manage_employees'), async (req, res) => {
    await removeDocument(deps.db, actorOf(req), idParam(req), idParam(req, 'docId'), uploadsDir);
    res.json({ ok: true });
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
