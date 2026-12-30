import { Router } from 'express';
import { z } from 'zod';
import { AUDIT_ACTIONS } from '@a1/core/audit';
import type { AppDeps } from '../deps';
import { parseBody } from '../lib/validate';
import { requirePermission, requireSession } from '../middleware/session';

const PAGE_SIZE = 50;

const query = z.object({
  action: z.enum(AUDIT_ACTIONS).optional(),
  actorId: z.string().max(36).optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

export function auditRoutes(deps: AppDeps): Router {
  const router = Router();

  /** Read-only audit log, newest first, 50 a page. Needs view_audit_log. */
  router.get('/', requireSession(deps), requirePermission('view_audit_log'), async (req, res) => {
    const q = parseBody(query, req.query);
    const createdAt: { gte?: Date; lt?: Date } = {};
    if (q.from) createdAt.gte = new Date(`${q.from}T00:00:00Z`);
    if (q.to) createdAt.lt = new Date(new Date(`${q.to}T00:00:00Z`).getTime() + 24 * 60 * 60 * 1000);
    const where = {
      ...(q.action ? { action: q.action } : {}),
      ...(q.actorId ? { actorId: q.actorId } : {}),
      ...(q.from || q.to ? { createdAt } : {}),
    };

    const [total, rows, actors] = await Promise.all([
      deps.db.auditEntry.count({ where }),
      deps.db.auditEntry.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (q.page - 1) * PAGE_SIZE,
        take: PAGE_SIZE,
        include: { actor: { select: { id: true, name: true } } },
      }),
      deps.db.user.findMany({
        where: { auditEntries: { some: {} } },
        select: { id: true, name: true },
        orderBy: { name: 'asc' },
      }),
    ]);

    res.json({
      entries: rows.map((row) => ({
        id: row.id,
        at: row.createdAt.toISOString(),
        action: row.action,
        summary: row.summary,
        actor: row.actor,
        targetType: row.targetType,
        targetId: row.targetId,
        ipAddress: row.ipAddress,
        details: row.details ?? null,
      })),
      page: q.page,
      pageSize: PAGE_SIZE,
      total,
      filters: { actions: AUDIT_ACTIONS, actors },
    });
  });

  return router;
}
