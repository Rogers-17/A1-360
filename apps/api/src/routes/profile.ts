import path from 'node:path';
import express, { Router } from 'express';
import { listQuery, profileInput } from '@a1/core/people';
import {
  getOwnActivity,
  getOwnProfile,
  getOwnStaffCard,
  getSecurityInfo,
  photoFile,
  PHOTO_MAX_BYTES,
  removeOwnPhoto,
  setOwnPhoto,
  updateOwnProfile,
} from '@a1/core/services';
import type { AppDeps } from '../deps';
import { HttpError, notFound } from '../lib/http-error';
import { actorOf, parseQuery, userIdParam } from '../lib/params';
import { parseBody } from '../lib/validate';
import { requireSession } from '../middleware/session';

/** Today's date in Monrovia, YYYY-MM-DD. */
const monroviaToday = (now: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Monrovia' }).format(now);

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/octet-stream'];

/**
 * My profile (P2): only the signed-in person's own records, so no id in the
 * path. Photos are stored outside the app folders and sent only to a
 * signed-in user.
 */
export function profileRoutes(deps: AppDeps): Router {
  const router = Router();
  const uploadsDir = path.resolve(deps.env.UPLOADS_DIR);
  const session = requireSession(deps);
  router.use('/profile', session);

  router.get('/profile', async (req, res) => {
    res.json({ profile: await getOwnProfile(deps.db, req.user!.id) });
  });

  router.patch('/profile', async (req, res) => {
    const changed = await updateOwnProfile(deps.db, actorOf(req), parseBody(profileInput, req.body), monroviaToday(deps.now()));
    res.json({ changed, profile: await getOwnProfile(deps.db, req.user!.id) });
  });

  router.put('/profile/photo', express.raw({ type: PHOTO_TYPES, limit: PHOTO_MAX_BYTES }), async (req, res) => {
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
      throw new HttpError(400, 'invalid_photo', 'Choose a JPEG, PNG or WebP photo to upload.');
    }
    res.json({ photo: await setOwnPhoto(deps.db, actorOf(req), req.body, uploadsDir) });
  });

  router.delete('/profile/photo', async (req, res) => {
    await removeOwnPhoto(deps.db, actorOf(req), uploadsDir);
    res.json({ ok: true });
  });

  router.get('/profile/staff-card', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ card: await getOwnStaffCard(deps.db, actorOf(req), deps.env.ATTENDANCE_QR_SECRET) });
  });

  router.get('/profile/security', async (req, res) => {
    res.json({ security: await getSecurityInfo(deps.db, req.user!.id) });
  });

  router.get('/profile/activity', async (req, res) => {
    const { page, pageSize } = parseQuery(listQuery, req.query);
    res.json(await getOwnActivity(deps.db, req.user!.id, page, pageSize));
  });

  /** Anyone signed in may see a colleague's photo. Private cache, revalidated by ETag. */
  router.get('/people/:userId/photo', session, async (req, res) => {
    const found = await photoFile(deps.db, userIdParam(req, 'userId'), uploadsDir);
    if (!found) throw notFound('No photo.');
    // Sent relative to the uploads folder: only the key's own path is checked
    // for dot-segments, so an uploads folder like `.uploads` works.
    res.sendFile(found.key, { root: uploadsDir, headers: { 'Cache-Control': 'private, max-age=300' }, dotfiles: 'deny' }, (error) => {
      if (error && !res.headersSent) res.status(404).json(notFound('No photo.').toBody());
    });
  });

  return router;
}
