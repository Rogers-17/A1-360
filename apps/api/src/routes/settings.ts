import { Router, type Request } from 'express';
import type { PermissionCode } from '@a1/core/auth';
import {
  addQuestion,
  createServiceType,
  createStatusOption,
  getCompany,
  getPolicy,
  getServiceType,
  getStatusOption,
  listSequences,
  listServiceTypes,
  listStatusOptions,
  moveQuestion,
  retireQuestion,
  updateCompany,
  updatePolicy,
  updateSequence,
  updateServiceType,
  updateStatusOption,
  type Actor,
} from '@a1/core/services';
import {
  companyInput,
  isSequenceKey,
  moveInput,
  numberingUpdate,
  policyInput,
  questionCreate,
  retireInput,
  serviceTypeCreate,
  serviceTypeUpdate,
  statusCreate,
  statusUpdate,
} from '@a1/core/settings';
import type { AppDeps } from '../deps';
import { notFound } from '../lib/http-error';
import { requestMeta } from '../lib/request-meta';
import { parseBody } from '../lib/validate';
import { requirePermission, requireSession } from '../middleware/session';

const actorOf = (req: Request): Actor => ({ userId: req.user!.id, ...requestMeta(req) });

/** `:id` as a positive integer; anything else is a 404, not a 500. */
function idParam(req: Request, name = 'id'): number {
  const raw = req.params[name];
  const id = typeof raw === 'string' && /^\d{1,9}$/.test(raw) ? Number(raw) : 0;
  if (id < 1) throw notFound();
  return id;
}

/**
 * Settings (P1): company details, policy values, service types and their
 * questions, status lists and numbering. Thin: validate, check the
 * permission, call the service, return JSON. The rules live in @a1/core.
 */
export function settingsRoutes(deps: AppDeps): Router {
  const router = Router();
  router.use(requireSession(deps));
  const can = (code: PermissionCode) => requirePermission(code);

  // Company details and policy values: manage_company_details (Palm Nova).
  router.get('/company', can('manage_company_details'), async (_req, res) => {
    res.json({ company: await getCompany(deps.db) });
  });
  router.patch('/company', can('manage_company_details'), async (req, res) => {
    const input = parseBody(companyInput, req.body);
    res.json({ company: await updateCompany(deps.db, actorOf(req), input) });
  });

  router.get('/policy', can('manage_company_details'), async (_req, res) => {
    res.json(await getPolicy(deps.db));
  });
  router.patch('/policy', can('manage_company_details'), async (req, res) => {
    const input = parseBody(policyInput, req.body);
    res.json(await updatePolicy(deps.db, actorOf(req), input));
  });

  // Service types and their assessment questions: manage_service_types.
  router.get('/service-types', can('manage_service_types'), async (_req, res) => {
    res.json({ serviceTypes: await listServiceTypes(deps.db) });
  });
  router.post('/service-types', can('manage_service_types'), async (req, res) => {
    const input = parseBody(serviceTypeCreate, req.body);
    res.status(201).json({ serviceType: await createServiceType(deps.db, actorOf(req), input) });
  });
  router.get('/service-types/:id', can('manage_service_types'), async (req, res) => {
    res.json({ serviceType: await getServiceType(deps.db, idParam(req)) });
  });
  router.patch('/service-types/:id', can('manage_service_types'), async (req, res) => {
    const id = idParam(req);
    const input = parseBody(serviceTypeUpdate, req.body);
    res.json({ serviceType: await updateServiceType(deps.db, actorOf(req), id, input) });
  });
  router.post('/service-types/:id/questions', can('manage_service_types'), async (req, res) => {
    const id = idParam(req);
    const input = parseBody(questionCreate, req.body);
    res.status(201).json({ question: await addQuestion(deps.db, actorOf(req), id, input) });
  });
  router.post('/questions/:id/move', can('manage_service_types'), async (req, res) => {
    const id = idParam(req);
    const { direction } = parseBody(moveInput, req.body);
    res.json({ serviceType: await moveQuestion(deps.db, actorOf(req), id, direction) });
  });
  router.post('/questions/:id/retire', can('manage_service_types'), async (req, res) => {
    const id = idParam(req);
    const { reason } = parseBody(retireInput, req.body);
    res.json({ question: await retireQuestion(deps.db, actorOf(req), id, reason) });
  });

  // Status lists: manage_status_lists.
  router.get('/status-options', can('manage_status_lists'), async (_req, res) => {
    res.json(await listStatusOptions(deps.db));
  });
  router.post('/status-options', can('manage_status_lists'), async (req, res) => {
    const input = parseBody(statusCreate, req.body);
    res.status(201).json({ status: await createStatusOption(deps.db, actorOf(req), input) });
  });
  router.get('/status-options/:id', can('manage_status_lists'), async (req, res) => {
    res.json({ status: await getStatusOption(deps.db, idParam(req)) });
  });
  router.patch('/status-options/:id', can('manage_status_lists'), async (req, res) => {
    const id = idParam(req);
    const input = parseBody(statusUpdate, req.body);
    res.json({ status: await updateStatusOption(deps.db, actorOf(req), id, input) });
  });

  // Numbering: manage_company_details (the registry has no separate code).
  router.get('/numbering', can('manage_company_details'), async (_req, res) => {
    res.json({ sequences: await listSequences(deps.db, deps.now()) });
  });
  router.patch('/numbering/:key', can('manage_company_details'), async (req, res) => {
    const key = String(req.params.key ?? '');
    if (!isSequenceKey(key)) throw notFound('That record type does not exist.');
    const input = parseBody(numberingUpdate, req.body);
    res.json({ sequence: await updateSequence(deps.db, actorOf(req), key, input, deps.now()) });
  });

  return router;
}
