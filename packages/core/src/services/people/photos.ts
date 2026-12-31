import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import type { PrismaClient } from '../../generated/prisma/client';
import { audit } from '../../audit';
import { RuleError, type Actor } from '../errors';

/**
 * Staff photos (Palm Nova's rules): JPEG, PNG or WebP up to 8 MB, recognised
 * by content not by name; turned upright, transparency flattened onto white,
 * cropped to a 400×400 JPEG at quality 85. Re-encoding drops EXIF and GPS.
 * Files live in UPLOADS_DIR (outside the app folders) under a random name
 * and are only ever sent by the API to a signed-in user.
 */
export const PHOTO_MAX_BYTES = 8 * 1024 * 1024;
const MAX_PIXELS = 60_000_000;
const KEY_PATTERN = /^photos\/[0-9a-f-]{36}\.jpg$/;

const refuse = (message: string, status: 400 | 413 = 400) => new RuleError(status, status === 413 ? 'too_large' : 'invalid_photo', message);

export async function processPhoto(input: Buffer): Promise<Buffer> {
  if (input.length > PHOTO_MAX_BYTES) throw refuse('That photo is over 8 MB. Try a smaller one.', 413);
  let format: string | undefined;
  try {
    format = (await sharp(input, { limitInputPixels: MAX_PIXELS }).metadata()).format;
  } catch (error) {
    if (/pixel limit/i.test((error as Error).message)) throw refuse('That image is too large to process.');
    throw refuse('That file could not be read as a photo.');
  }
  if (!format || !['jpeg', 'png', 'webp'].includes(format)) throw refuse('Use a JPEG, PNG or WebP photo.');
  try {
    return await sharp(input, { limitInputPixels: MAX_PIXELS })
      .rotate()
      .flatten({ background: '#ffffff' })
      .resize(400, 400, { fit: 'cover', position: 'attention' })
      .jpeg({ quality: 85, mozjpeg: true })
      .toBuffer();
  } catch (error) {
    if (/pixel limit/i.test((error as Error).message)) throw refuse('That image is too large to process.');
    throw refuse('That file could not be read as a photo.');
  }
}

const fileFor = (uploadsDir: string, key: string) => path.resolve(uploadsDir, ...key.split('/'));

async function removeFile(uploadsDir: string, key: string | null | undefined) {
  if (key && KEY_PATTERN.test(key)) await rm(fileFor(uploadsDir, key), { force: true });
}

export async function setOwnPhoto(db: PrismaClient, actor: Actor, upload: Buffer, uploadsDir: string): Promise<{ updatedAt: string }> {
  const jpeg = await processPhoto(upload);
  const key = `photos/${randomUUID()}.jpg`;
  await mkdir(path.resolve(uploadsDir, 'photos'), { recursive: true });
  await writeFile(fileFor(uploadsDir, key), jpeg);

  const previous = await db.personalProfile.findUnique({ where: { userId: actor.userId }, select: { photoKey: true } });
  const now = new Date();
  await db.personalProfile.upsert({
    where: { userId: actor.userId },
    create: { userId: actor.userId, photoKey: key, photoUpdatedAt: now },
    update: { photoKey: key, photoUpdatedAt: now },
  });
  await removeFile(uploadsDir, previous?.photoKey);
  await audit(db, {
    actorId: actor.userId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    action: 'profile.photo_changed',
    targetType: 'personal_profile',
    targetId: actor.userId,
    summary: 'Changed own photo',
  });
  return { updatedAt: now.toISOString() };
}

export async function removeOwnPhoto(db: PrismaClient, actor: Actor, uploadsDir: string): Promise<void> {
  const previous = await db.personalProfile.findUnique({ where: { userId: actor.userId }, select: { photoKey: true } });
  if (!previous?.photoKey) return;
  await db.personalProfile.update({ where: { userId: actor.userId }, data: { photoKey: null, photoUpdatedAt: null } });
  await removeFile(uploadsDir, previous.photoKey);
  await audit(db, {
    actorId: actor.userId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    action: 'profile.photo_removed',
    targetType: 'personal_profile',
    targetId: actor.userId,
    summary: 'Removed own photo',
  });
}

/**
 * Someone's photo, or null when they have none: its key (the path inside the
 * uploads folder, safe by pattern) and its full path.
 */
export async function photoFile(
  db: PrismaClient,
  userId: string,
  uploadsDir: string,
): Promise<{ key: string; file: string; updatedAt: Date } | null> {
  const p = await db.personalProfile.findUnique({ where: { userId }, select: { photoKey: true, photoUpdatedAt: true } });
  if (!p?.photoKey || !p.photoUpdatedAt || !KEY_PATTERN.test(p.photoKey)) return null;
  return { key: p.photoKey, file: fileFor(uploadsDir, p.photoKey), updatedAt: p.photoUpdatedAt };
}
