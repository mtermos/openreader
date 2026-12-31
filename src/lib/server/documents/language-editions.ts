import { and, eq } from 'drizzle-orm';
import { planParagraphs } from '@openreader/tts/paragraphs';
import { db } from '@openreader/database';
import { documents } from '@openreader/database/schema';
import { ApiRequestError } from '@/lib/server/api/responses';
import type { AudiobookCaller } from '@/lib/server/audiobooks/audiobooks';
import { getComputeWorkerClient } from '@/lib/server/compute-worker/client';
import type { ComputeOperation } from '@/lib/server/compute-worker/protocol';
import { readDocumentPlan } from '@/lib/server/documents/plan';
import { currentEditionGroup } from '@/lib/server/documents/translated-copies';
import { readTranslationModel } from '@/lib/server/user/preferences-store';
import { resolveUserDocumentScope, type ResolvedSegmentDocumentScope } from '@/lib/server/tts/segments-auth';
import {
  EDITION_LANGUAGES,
  editionsAlignByParagraph,
  isEditionLanguage,
  memberLanguage,
  type EditionLanguage,
  type EditionSlot,
  type EditionTranslation,
  type LanguageEditionGroup,
  type LanguageEditionsStatus,
  type TranslatedCopyText,
} from '@/lib/shared/language-editions';
import { offerReaderLanguage } from '@/lib/shared/reader-languages';

type Owner = { userId: string };

/**
 * Copies are always made from the group's original, so every copy lines up
 * with every other. A copy's own original is the document it came from.
 */
function translationSourceId(group: LanguageEditionGroup | null, documentId: string): string {
  return group?.members.find((member) => member.documentId === documentId)?.translatedFrom ?? documentId;
}

async function ownedScope(owner: Owner, documentId: string): Promise<ResolvedSegmentDocumentScope> {
  const scope = await resolveUserDocumentScope({ userId: owner.userId, isAnonymous: false }, documentId);
  if (!scope) throw new ApiRequestError(404, 'DOCUMENT_NOT_FOUND', 'Document not found.');
  return scope;
}

async function documentLanguage(owner: Owner, documentId: string): Promise<EditionLanguage | null> {
  const [row] = await db.select({ language: documents.language }).from(documents)
    .where(and(eq(documents.id, documentId), eq(documents.userId, owner.userId))).limit(1);
  const offered = offerReaderLanguage(row?.language);
  return isEditionLanguage(offered) ? offered : null;
}

function translationOf(operation: ComputeOperation | null): EditionTranslation | null {
  if (!operation || operation.status === 'succeeded') return null;
  // A stopped copy reads as never started.
  if (operation.status === 'failed' && operation.error?.code === 'TRANSLATION_CANCELLED') return null;
  const progress = (operation.progress ?? {}) as Partial<{
    phase: EditionTranslation['phase'];
    completedParagraphs: number;
    totalParagraphs: number;
    downloadedBytes: number;
    totalBytes: number;
  }>;
  return {
    operationId: operation.opId,
    status: operation.status,
    phase: progress.phase ?? null,
    completedParagraphs: Number(progress.completedParagraphs) || 0,
    totalParagraphs: Number(progress.totalParagraphs) || 0,
    downloadedBytes: typeof progress.downloadedBytes === 'number' ? progress.downloadedBytes : null,
    totalBytes: typeof progress.totalBytes === 'number' ? progress.totalBytes : null,
    error: operation.status === 'failed' ? operation.error?.message ?? 'The translation failed.' : null,
  };
}

/** The language switch for one document: each language's document, or the copy being made. */
export async function languageEditionsStatus(owner: Owner, documentId: string): Promise<LanguageEditionsStatus> {
  const own = await ownedScope(owner, documentId);
  const { group, documents: found } = await currentEditionGroup(owner.userId, documentId);
  const ownLanguage = group?.members.find((member) => member.documentId === documentId)?.language
    ?? await documentLanguage(owner, documentId);
  const keyed = new Map<EditionLanguage, string>();
  const others: LanguageEditionsStatus['others'] = [];
  if (ownLanguage) keyed.set(ownLanguage, documentId);
  for (const member of group?.members ?? []) {
    if (member.documentId === documentId) continue;
    const row = found.get(member.documentId);
    if (!row) continue;
    const language = memberLanguage(member, row.language);
    if (language && !keyed.has(language)) keyed.set(language, member.documentId);
    else others.push({ id: row.id, name: row.name, type: row.type });
  }
  const sourceId = translationSourceId(group, documentId);
  const storageUserId = (await ownedScope(owner, sourceId).catch(() => null))?.storageUserId ?? null;
  const client = getComputeWorkerClient();
  const slots = await Promise.all(EDITION_LANGUAGES.map(async (language): Promise<EditionSlot> => {
    const memberId = keyed.get(language);
    if (memberId) {
      const self = memberId === documentId;
      const row = self ? { id: documentId, name: own.documentName, type: own.readerType } : found.get(memberId);
      return {
        language,
        document: row ? { id: row.id, name: row.name, type: row.type } : null,
        aligned: self || (group ? editionsAlignByParagraph(group, documentId, memberId) : false),
        translation: null,
      };
    }
    const operation = storageUserId && language !== ownLanguage
      ? (await client.getDocumentTranslation({ storageUserId, sourceDocumentId: sourceId, targetLanguage: language })
        .catch(() => ({ operation: null }))).operation as ComputeOperation | null
      : null;
    return { language, document: null, aligned: false, translation: translationOf(operation) };
  }));
  const originalLanguage = sourceId === documentId ? ownLanguage ?? null
    : slots.find((slot) => slot.document?.id === sourceId)?.language ?? null;
  return { documentId, language: ownLanguage ?? null, originalLanguage, slots, others };
}

/** Starts the copy into one language, or joins it. A language the group already has is left alone. */
export async function startTranslatedCopy(owner: Owner, documentId: string, target: EditionLanguage): Promise<LanguageEditionsStatus> {
  const status = await languageEditionsStatus(owner, documentId);
  if (status.slots.find((slot) => slot.language === target)?.document) return status;
  const { group } = await currentEditionGroup(owner.userId, documentId);
  const sourceId = translationSourceId(group, documentId);
  const sourceLanguage = group?.members.find((member) => member.documentId === sourceId)?.language
    ?? await documentLanguage(owner, sourceId);
  if (!sourceLanguage) {
    throw new ApiRequestError(409, 'DOCUMENT_LANGUAGE_UNKNOWN', 'Choose this book\'s language (English, French or Arabic) in its settings first.');
  }
  if (sourceLanguage === target) return status;
  const scope = await ownedScope(owner, sourceId);
  const caller: AudiobookCaller = { scope, subject: { userId: owner.userId, isAnonymous: false }, mayGenerate: false };
  const plan = await readDocumentPlan(caller, sourceId);
  const { offline } = await readTranslationModel(owner.userId);
  await getComputeWorkerClient().createDocumentTranslation({
    userId: owner.userId,
    storageUserId: scope.storageUserId,
    sourceDocumentId: sourceId,
    translator: offline,
    sourceLanguage,
    targetLanguage: target,
    planObjectKey: plan.planObjectKey,
    title: scope.documentName.slice(0, 512),
  });
  return languageEditionsStatus(owner, documentId);
}

export async function cancelTranslatedCopy(owner: Owner, documentId: string, target: EditionLanguage): Promise<LanguageEditionsStatus> {
  await ownedScope(owner, documentId);
  const { group } = await currentEditionGroup(owner.userId, documentId);
  const sourceId = translationSourceId(group, documentId);
  const scope = await ownedScope(owner, sourceId);
  await getComputeWorkerClient().cancelDocumentTranslation({
    storageUserId: scope.storageUserId,
    sourceDocumentId: sourceId,
    targetLanguage: target,
  });
  return languageEditionsStatus(owner, documentId);
}

/**
 * The paragraphs of the edition in one language that lines up with this
 * document paragraph by paragraph: a translated copy, or a copy's original.
 */
export async function translatedCopyText(owner: Owner, documentId: string, language: EditionLanguage): Promise<TranslatedCopyText> {
  await ownedScope(owner, documentId);
  const { group, documents: found } = await currentEditionGroup(owner.userId, documentId);
  const copy = group?.members.find((member) => (
    member.documentId !== documentId
    && found.has(member.documentId)
    && memberLanguage(member, found.get(member.documentId)?.language) === language
    && editionsAlignByParagraph(group, documentId, member.documentId)
  ));
  if (!copy) throw new ApiRequestError(404, 'TRANSLATED_COPY_NOT_FOUND', 'This book has no translated copy in that language.');
  const scope = await ownedScope(owner, copy.documentId);
  const caller: AudiobookCaller = { scope, subject: { userId: owner.userId, isAnonymous: false }, mayGenerate: false };
  const plan = await readDocumentPlan(caller, copy.documentId);
  return {
    documentId: copy.documentId,
    paragraphs: planParagraphs(plan.segments).map((paragraph) => paragraph.map((segment) => segment.text.trim()).join(' ')),
  };
}

/** A copy's progress stream is only for the owner of the document it is made from. */
export async function authorizeTranslationOperation(owner: Owner, documentId: string, operationId: string): Promise<boolean> {
  await ownedScope(owner, documentId);
  const { group } = await currentEditionGroup(owner.userId, documentId);
  const sourceId = translationSourceId(group, documentId);
  const scope = await ownedScope(owner, sourceId);
  const operation = await getComputeWorkerClient().getOperation(operationId);
  const subject = operation?.subject;
  return subject?.kind === 'document_translation'
    && subject.documentId === sourceId
    && subject.storageUserId === scope.storageUserId;
}
