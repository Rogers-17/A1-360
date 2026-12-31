import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { Prisma, PrismaClient } from '../../generated/prisma/client';
import { audit } from '../../audit';
import { employeeTeamFilter, scopeWhere } from '../../auth/scope';
import { SELF_DOCUMENT_TYPES, type DocumentTypeValue } from '../../people/schemas';
import { notFound, RuleError } from '../errors';
import type { PeopleActor } from './access';

/**
 * Documents on the staff record (decision A4): PDF, JPEG or PNG up to 10 MB,
 * recognised by content, kept in UPLOADS_DIR/documents under a random name
 * and sent only by the API. Who sees them: HR (manage_employees in scope),
 * the person, and others who may view the record (their supervisor), except
 * contracts, which stay between HR and the person.
 */
export const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;
const KEY_PATTERN = /^documents\/[0-9a-f-]{36}\.(pdf|jpg|png)$/;
const PRIVATE_TYPES: ReadonlyArray<DocumentTypeValue> = ['contract'];

export const DOCUMENT_TYPE_LABELS: Record<DocumentTypeValue, string> = {
  cv: 'CV',
  id_document: 'ID card or passport',
  contract: 'Contract',
  appointment_letter: 'Appointment letter',
  certificate: 'Certificate',
  resignation_letter: 'Resignation letter',
  other: 'Other',
};

export type DocumentView = {
  id: number;
  type: DocumentTypeValue;
  typeLabel: string;
  title: string;
  mimeType: string;
  sizeBytes: number;
  uploadedBy: string | null;
  createdAt: string;
};

export type DocumentAccess = {
  employee: { id: number; userId: string; name: string };
  own: boolean;
  manage: boolean;
  /** Types this actor may see; empty means no access at all. */
  visible: DocumentTypeValue[];
  /** Types this actor may upload. */
  uploadable: DocumentTypeValue[];
};

const ALL_TYPES = Object.keys(DOCUMENT_TYPE_LABELS) as DocumentTypeValue[];

/** What a file really is, from its first bytes. */
export function sniffDocument(buf: Buffer): { mimeType: string; ext: 'pdf' | 'jpg' | 'png' } | null {
  if (buf.length >= 5 && buf.subarray(0, 5).toString('latin1') === '%PDF-') return { mimeType: 'application/pdf', ext: 'pdf' };
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { mimeType: 'image/jpeg', ext: 'jpg' };
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { mimeType: 'image/png', ext: 'png' };
  }
  return null;
}

async function inScope(db: PrismaClient, actor: PeopleActor, id: number, code: 'view_employees' | 'manage_employees') {
  const scope = scopeWhere<Prisma.EmployeeWhereInput>(actor.permissions, code, { team: employeeTeamFilter(actor.userId) });
  if (!scope) return false;
  return !!(await db.employee.findFirst({ where: { AND: [{ id }, scope] }, select: { id: true } }));
}

/** Works out what this actor may do with one record's documents. No access at all is a 404. */
export async function documentAccess(db: PrismaClient, actor: PeopleActor, employeeId: number): Promise<DocumentAccess> {
  const e = await db.employee.findUnique({ where: { id: employeeId }, select: { id: true, userId: true, user: { select: { name: true } } } });
  if (!e) throw notFound('That employee is not on the register.');
  const own = e.userId === actor.userId;
  const manage = await inScope(db, actor, employeeId, 'manage_employees');
  const view = manage || (await inScope(db, actor, employeeId, 'view_employees'));
  let visible: DocumentTypeValue[] = [];
  if (own || manage) visible = ALL_TYPES;
  else if (view) visible = ALL_TYPES.filter((t) => !PRIVATE_TYPES.includes(t));
  if (visible.length === 0) throw notFound('That employee is not on the register (or not in your team).');
  return {
    employee: { id: e.id, userId: e.userId, name: e.user.name },
    own,
    manage,
    visible,
    uploadable: manage ? ALL_TYPES : own ? [...SELF_DOCUMENT_TYPES] : [],
  };
}

const fileFor = (uploadsDir: string, key: string) => path.resolve(uploadsDir, ...key.split('/'));

export async function listDocuments(db: PrismaClient, actor: PeopleActor, employeeId: number): Promise<{ documents: DocumentView[]; access: DocumentAccess }> {
  const access = await documentAccess(db, actor, employeeId);
  const rows = await db.employeeDocument.findMany({
    where: { employeeId, type: { in: access.visible } },
    orderBy: { createdAt: 'desc' },
    select: { id: true, type: true, title: true, mimeType: true, sizeBytes: true, createdAt: true, uploadedBy: { select: { name: true } } },
  });
  return {
    access,
    documents: rows.map((r) => ({
      id: r.id,
      type: r.type,
      typeLabel: DOCUMENT_TYPE_LABELS[r.type],
      title: r.title,
      mimeType: r.mimeType,
      sizeBytes: r.sizeBytes,
      uploadedBy: r.uploadedBy?.name ?? null,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

export async function addDocument(
  db: PrismaClient,
  actor: PeopleActor,
  employeeId: number,
  input: { type: DocumentTypeValue; title: string },
  upload: Buffer,
  uploadsDir: string,
): Promise<DocumentView> {
  const access = await documentAccess(db, actor, employeeId);
  if (!access.uploadable.includes(input.type)) {
    throw new RuleError(403, 'forbidden', access.own ? 'You can add your CV and ID here. HR adds the other documents.' : 'Only HR adds documents to a staff record.');
  }
  if (upload.length > DOCUMENT_MAX_BYTES) throw new RuleError(413, 'too_large', 'That file is over 10 MB. Try a smaller one.');
  const kind = sniffDocument(upload);
  if (!kind) throw new RuleError(400, 'invalid_document', 'Use a PDF, JPEG or PNG file.');

  const key = `documents/${randomUUID()}.${kind.ext}`;
  await mkdir(path.resolve(uploadsDir, 'documents'), { recursive: true });
  await writeFile(fileFor(uploadsDir, key), upload);
  let row;
  try {
    row = await db.employeeDocument.create({
      data: { employeeId, type: input.type, title: input.title, fileKey: key, mimeType: kind.mimeType, sizeBytes: upload.length, uploadedById: actor.userId },
      select: { id: true, createdAt: true },
    });
  } catch (error) {
    await rm(fileFor(uploadsDir, key), { force: true });
    throw error;
  }
  await audit(db, {
    actorId: actor.userId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    action: 'employee.document_added',
    targetType: 'employee',
    targetId: String(employeeId),
    summary: `Added a document (${DOCUMENT_TYPE_LABELS[input.type]}: ${input.title}) to the record of ${access.employee.name}`,
  });
  return {
    id: row.id,
    type: input.type,
    typeLabel: DOCUMENT_TYPE_LABELS[input.type],
    title: input.title,
    mimeType: kind.mimeType,
    sizeBytes: upload.length,
    uploadedBy: null,
    createdAt: row.createdAt.toISOString(),
  };
}

/** The file to send, or a 404 when the actor may not see it. */
export async function documentFile(
  db: PrismaClient,
  actor: PeopleActor,
  employeeId: number,
  documentId: number,
): Promise<{ key: string; mimeType: string; downloadName: string }> {
  const access = await documentAccess(db, actor, employeeId);
  const d = await db.employeeDocument.findFirst({ where: { id: documentId, employeeId, type: { in: access.visible } } });
  if (!d || !KEY_PATTERN.test(d.fileKey)) throw notFound('No such document.');
  const ext = d.fileKey.slice(d.fileKey.lastIndexOf('.'));
  const safeTitle = d.title.replace(/[^\w .-]+/g, '').trim().slice(0, 80) || 'document';
  return { key: d.fileKey, mimeType: d.mimeType, downloadName: `${safeTitle}${ext}` };
}

export async function removeDocument(db: PrismaClient, actor: PeopleActor, employeeId: number, documentId: number, uploadsDir: string): Promise<void> {
  const access = await documentAccess(db, actor, employeeId);
  if (!access.manage) throw new RuleError(403, 'forbidden', 'Only HR removes documents from a staff record.');
  const d = await db.employeeDocument.findFirst({ where: { id: documentId, employeeId } });
  if (!d) throw notFound('No such document.');
  await db.employeeDocument.delete({ where: { id: d.id } });
  if (KEY_PATTERN.test(d.fileKey)) await rm(fileFor(uploadsDir, d.fileKey), { force: true });
  await audit(db, {
    actorId: actor.userId,
    ipAddress: actor.ipAddress,
    userAgent: actor.userAgent,
    action: 'employee.document_removed',
    targetType: 'employee',
    targetId: String(employeeId),
    summary: `Removed a document (${DOCUMENT_TYPE_LABELS[d.type]}: ${d.title}) from the record of ${access.employee.name}`,
  });
}
