import type { AnswerType, PrismaClient, Respondent } from '../../generated/prisma/client';
import { audit, diffFields } from '../../audit';
import { moveInList } from '../../settings/rules';
import type { QuestionCreate, ServiceTypeCreate, ServiceTypeUpdate } from '../../settings/schemas';
import { conflict, invalid, notFound, type Actor } from '../errors';

export type ServiceTypeSummary = {
  id: number;
  code: string;
  name: string;
  description: string | null;
  position: number;
  isActive: boolean;
  activeQuestions: number;
};

export type QuestionView = {
  id: number;
  text: string;
  helpText: string | null;
  answerType: AnswerType;
  respondent: Respondent;
  choices: string[];
  isRequired: boolean;
  position: number;
  retiredAt: string | null;
  retiredBy: string | null;
};

export type ServiceTypeDetail = ServiceTypeSummary & { questions: QuestionView[] };

const asStrings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

type QuestionRow = {
  id: number;
  text: string;
  helpText: string | null;
  answerType: AnswerType;
  respondent: Respondent;
  choices: unknown;
  isRequired: boolean;
  position: number;
  retiredAt: Date | null;
  retiredBy: { name: string } | null;
};

const questionView = (q: QuestionRow): QuestionView => ({
  id: q.id,
  text: q.text,
  helpText: q.helpText,
  answerType: q.answerType,
  respondent: q.respondent,
  choices: asStrings(q.choices),
  isRequired: q.isRequired,
  position: q.position,
  retiredAt: q.retiredAt?.toISOString() ?? null,
  retiredBy: q.retiredBy?.name ?? null,
});

const ACTIVE_ORDER = [{ position: 'asc' as const }, { id: 'asc' as const }];

function auditAs(db: PrismaClient, actor: Actor) {
  return (entry: Omit<Parameters<typeof audit>[1], 'actorId' | 'ipAddress' | 'userAgent'>) =>
    audit(db, { ...entry, actorId: actor.userId, ipAddress: actor.ipAddress, userAgent: actor.userAgent });
}

export async function listServiceTypes(db: PrismaClient): Promise<ServiceTypeSummary[]> {
  const rows = await db.serviceType.findMany({
    orderBy: [{ position: 'asc' }, { name: 'asc' }],
    include: { _count: { select: { questions: { where: { retiredAt: null } } } } },
  });
  return rows.map((r) => ({
    id: r.id,
    code: r.code,
    name: r.name,
    description: r.description,
    position: r.position,
    isActive: r.isActive,
    activeQuestions: r._count.questions,
  }));
}

/** One service type with its questions: active ones in order, then retired ones (newest first). */
export async function getServiceType(db: PrismaClient, id: number): Promise<ServiceTypeDetail> {
  const row = await db.serviceType.findUnique({
    where: { id },
    include: {
      questions: { include: { retiredBy: { select: { name: true } } }, orderBy: ACTIVE_ORDER },
    },
  });
  if (!row) throw notFound('That service type does not exist.');
  const active = row.questions.filter((q) => !q.retiredAt);
  const retired = row.questions
    .filter((q) => q.retiredAt)
    .sort((a, b) => b.retiredAt!.getTime() - a.retiredAt!.getTime());
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    description: row.description,
    position: row.position,
    isActive: row.isActive,
    activeQuestions: active.length,
    questions: [...active, ...retired].map(questionView),
  };
}

export async function createServiceType(db: PrismaClient, actor: Actor, input: ServiceTypeCreate): Promise<ServiceTypeDetail> {
  const taken = await db.serviceType.findUnique({ where: { code: input.code }, select: { name: true } });
  if (taken) throw invalid({ code: `This code is already used by ${taken.name}.` });
  const last = await db.serviceType.aggregate({ _max: { position: true } });
  const row = await db.serviceType.create({
    data: {
      code: input.code,
      name: input.name,
      description: input.description,
      position: input.position ?? (last._max.position ?? 0) + 1,
      isActive: input.isActive,
      ...(input.isActive ? {} : { deactivatedAt: new Date(), deactivatedById: actor.userId }),
    },
  });
  await auditAs(db, actor)({
    action: 'service_type.created',
    targetType: 'service_type',
    targetId: String(row.id),
    summary: `Added service type "${row.name}" (${row.code})`,
    details: { after: { code: row.code, name: row.name, isActive: row.isActive } },
  });
  return getServiceType(db, row.id);
}

/** Name, description, position and "offered on new tickets". The code never changes. */
export async function updateServiceType(
  db: PrismaClient,
  actor: Actor,
  id: number,
  input: ServiceTypeUpdate,
): Promise<ServiceTypeDetail> {
  const current = await db.serviceType.findUnique({ where: { id } });
  if (!current) throw notFound('That service type does not exist.');
  const next = { ...input, position: input.position ?? current.position };
  const { before, after, changed } = diffFields(
    { name: current.name, description: current.description, position: current.position, isActive: current.isActive },
    next,
  );
  if (changed.length === 0) return getServiceType(db, id);

  const turnedOff = current.isActive && !input.isActive;
  const turnedOn = !current.isActive && input.isActive;
  await db.serviceType.update({
    where: { id },
    data: {
      ...next,
      ...(turnedOff ? { deactivatedAt: new Date(), deactivatedById: actor.userId } : {}),
      ...(turnedOn ? { deactivatedAt: null, deactivatedById: null } : {}),
    },
  });
  await auditAs(db, actor)({
    action: 'service_type.updated',
    targetType: 'service_type',
    targetId: String(id),
    summary: turnedOff
      ? `Stopped offering service type "${current.name}" on new tickets`
      : turnedOn
        ? `Offered service type "${input.name}" on new tickets again`
        : `Changed service type "${input.name}": ${changed.join(', ')}`,
    details: { before, after },
  });
  return getServiceType(db, id);
}

/** Adds a question at the end of the set. */
export async function addQuestion(
  db: PrismaClient,
  actor: Actor,
  serviceTypeId: number,
  input: QuestionCreate,
): Promise<QuestionView> {
  const type = await db.serviceType.findUnique({ where: { id: serviceTypeId }, select: { id: true, name: true } });
  if (!type) throw notFound('That service type does not exist.');
  const last = await db.assessmentQuestion.aggregate({ where: { serviceTypeId }, _max: { position: true } });
  const row = await db.assessmentQuestion.create({
    data: {
      serviceTypeId,
      text: input.text,
      helpText: input.helpText,
      answerType: input.answerType,
      respondent: input.respondent,
      choices: input.choices,
      isRequired: input.isRequired,
      position: (last._max.position ?? 0) + 1,
    },
    include: { retiredBy: { select: { name: true } } },
  });
  await auditAs(db, actor)({
    action: 'question.added',
    targetType: 'assessment_question',
    targetId: String(row.id),
    summary: `Added question to ${type.name}: "${row.text}"`,
    details: { after: { text: row.text, answerType: row.answerType, respondent: row.respondent } },
  });
  return questionView(row);
}

/** Moves an active question up or down among the active ones, and renumbers them 1, 2, 3… */
export async function moveQuestion(
  db: PrismaClient,
  actor: Actor,
  questionId: number,
  direction: 'up' | 'down',
): Promise<ServiceTypeDetail> {
  const question = await db.assessmentQuestion.findUnique({
    where: { id: questionId },
    include: { serviceType: { select: { name: true } } },
  });
  if (!question) throw notFound('That question does not exist.');
  if (question.retiredAt) throw invalid({ _: 'A retired question can’t be moved.' }, 'A retired question can’t be moved.');

  const active = await db.assessmentQuestion.findMany({
    where: { serviceTypeId: question.serviceTypeId, retiredAt: null },
    orderBy: ACTIVE_ORDER,
    select: { id: true, position: true },
  });
  const order = moveInList(
    active.map((q) => q.id),
    questionId,
    direction,
  );
  const updates = order
    .map((id, index) => ({ id, position: index + 1 }))
    .filter(({ id, position }) => active.find((q) => q.id === id)?.position !== position);
  if (updates.length > 0) {
    await db.$transaction(
      updates.map(({ id, position }) => db.assessmentQuestion.update({ where: { id }, data: { position } })),
    );
    const moved = order.indexOf(questionId) !== active.findIndex((q) => q.id === questionId);
    if (moved) {
      await auditAs(db, actor)({
        action: 'question.moved',
        targetType: 'assessment_question',
        targetId: String(questionId),
        summary: `Moved question ${direction} in ${question.serviceType.name}: "${question.text}"`,
      });
    }
  }
  return getServiceType(db, question.serviceTypeId);
}

/**
 * Retires a question: it stops appearing on new assessments. Never deleted,
 * so every answer already recorded keeps the question it was asked with.
 */
export async function retireQuestion(
  db: PrismaClient,
  actor: Actor,
  questionId: number,
  reason: string | null,
): Promise<QuestionView> {
  const question = await db.assessmentQuestion.findUnique({
    where: { id: questionId },
    include: { serviceType: { select: { name: true } } },
  });
  if (!question) throw notFound('That question does not exist.');
  if (question.retiredAt) throw conflict('This question is already retired.');

  const row = await db.assessmentQuestion.update({
    where: { id: questionId },
    data: { retiredAt: new Date(), retiredById: actor.userId },
    include: { retiredBy: { select: { name: true } } },
  });
  await auditAs(db, actor)({
    action: 'question.retired',
    targetType: 'assessment_question',
    targetId: String(questionId),
    summary: `Retired question in ${question.serviceType.name}: "${question.text}"${reason ? `. Reason: ${reason}` : ''}`,
    details: { before: { retiredAt: null }, after: { retiredAt: row.retiredAt?.toISOString() ?? null }, reason },
  });
  return questionView(row);
}
