import { Router } from 'express';
import { accountCreate, accountUpdate, reasonInput, userListQuery } from '@a1/core/people';
import {
  createAccount,
  deactivateUser,
  getUser,
  issueTemporaryPassword,
  listUsers,
  reactivateUser,
  updateAccount,
  type NewAccount,
} from '@a1/core/services';
import type { AppDeps } from '../deps';
import { accountCreatedMail } from '../lib/mail';
import { actorOf, parseQuery, userIdParam } from '../lib/params';
import { parseBody } from '../lib/validate';
import { requirePermission, requireSession } from '../middleware/session';

/** The "account created" email; a mail failure is logged, never fatal (the account exists). */
export async function sendAccountCreated(deps: AppDeps, account: NewAccount, createdBy: string): Promise<void> {
  try {
    await deps.sendMail(
      accountCreatedMail({
        to: account.email,
        name: account.name,
        roleNames: account.roleNames,
        staffId: account.staffId,
        createdBy,
        signInUrl: `${deps.env.APP_URL}/sign-in`,
      }),
    );
  } catch (error) {
    console.error('[mail] account-created email failed for user %s: %s', account.userId, (error as Error).message);
  }
}

/** The shape every "account created" answer has. The password is in this response only. */
export const createdBody = (account: NewAccount) => ({
  user: { id: account.userId, name: account.name, email: account.email, employeeId: account.employeeId, staffId: account.staffId },
  temporaryPassword: account.temporaryPassword,
});

/** Settings → Users (P2): accounts, their roles, and the admin-guarded actions. */
export function usersRoutes(deps: AppDeps): Router {
  const router = Router();
  router.use(requireSession(deps), requirePermission('manage_users'));

  router.get('/', async (req, res) => {
    res.json(await listUsers(deps.db, parseQuery(userListQuery, req.query)));
  });

  router.post('/', async (req, res) => {
    const account = await createAccount(deps.db, actorOf(req), parseBody(accountCreate, req.body));
    await sendAccountCreated(deps, account, req.user!.name);
    res.status(201).json(createdBody(account));
  });

  router.get('/:id', async (req, res) => {
    res.json({ user: await getUser(deps.db, actorOf(req), userIdParam(req)) });
  });

  router.patch('/:id', async (req, res) => {
    const id = userIdParam(req);
    await updateAccount(deps.db, actorOf(req), id, parseBody(accountUpdate, req.body));
    res.json({ user: await getUser(deps.db, actorOf(req), id) });
  });

  router.post('/:id/deactivate', async (req, res) => {
    const id = userIdParam(req);
    await deactivateUser(deps.db, actorOf(req), id, parseBody(reasonInput, req.body).reason);
    res.json({ user: await getUser(deps.db, actorOf(req), id) });
  });

  router.post('/:id/reactivate', async (req, res) => {
    const id = userIdParam(req);
    const temporaryPassword = await reactivateUser(deps.db, actorOf(req), id, parseBody(reasonInput, req.body).reason);
    res.json({ user: await getUser(deps.db, actorOf(req), id), temporaryPassword });
  });

  router.post('/:id/temporary-password', async (req, res) => {
    const id = userIdParam(req);
    const temporaryPassword = await issueTemporaryPassword(deps.db, actorOf(req), id, parseBody(reasonInput, req.body).reason);
    res.json({ temporaryPassword });
  });

  return router;
}
