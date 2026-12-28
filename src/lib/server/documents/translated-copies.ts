import path from 'path';
import { randomUUID } from 'node:crypto';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '@openreader/database';
import { documents } from '@openreader/database/schema';
import { ApiRequestError } from '@/lib/server/api/responses';
import { withDocumentBlobLease } from '@/lib/server/documents/blob-lease';
import { copyObjectKeyToDocument, isValidDocumentId } from '@/lib/server/documents/blobstore';
import { ensureVerifiedDocumentBlob } from '@/lib/server/documents/finalize-upload';
import { registerUploadedDocument } from '@/lib/server/documents/register-upload';
import { documentContentType, safeDocumentName } from '@/lib/server/documents/utils';
import { getS3Config } from '@/lib/server/storage/s3';
import { changePreferences, parseStoredPreferences, readStoredPreferences } from '@/lib/server/user/preferences-store';
import {
  EDITION_LANGUAGE_NAMES as LANGUAGE_NAMES,
  editionGroupOf,
  forgetEdition,
  isEditionLanguage,
  languageEditionsFromPairs,
  normalizeLanguageEditions,
  rememberTranslatedCopy,
  type EditionLanguage,
  type LanguageEditionGroup,
} from '@/lib/shared/language-editions';
import type { BaseDocument } from '@/types/documents';

/** A copy is named for its language, in that language. */
export function translatedCopyName(sourceName: string, language: EditionLanguage, format: 'md' | 'txt'): string {
  const base = path.parse(sourceName).name.replace(/\s*\((English|Français|العربية)\)$/u, '') || 'Document';
  return safeDocumentName(`${base} (${LANGUAGE_NAMES[language]}).${format}`, `document.${format}`);
}

export type TranslatedCopyRegistration = {
  userId: string;
  sourceDocumentId: string;
  sourceLanguage: EditionLanguage;
  targetLanguage: EditionLanguage;
  documentId: string;
  objectKey: string;
  byteLength: number;
  format: 'md' | 'txt';
};

/** Validates the worker's broker body. Null when anything is out of shape. */
export function parseTranslatedCopyRegistration(body: Record<string, unknown> | null): TranslatedCopyRegistration | null {
  if (!body) return null;
  const { userId, sourceDocumentId, sourceLanguage, targetLanguage, documentId, objectKey, byteLength, format } = body;
  if (typeof userId !== 'string' || !userId || userId.length > 256) return null;
  if (typeof sourceDocumentId !== 'string' || !isValidDocumentId(sourceDocumentId.toLowerCase())) return null;
  if (typeof documentId !== 'string' || !isValidDocumentId(documentId.toLowerCase())) return null;
  if (!isEditionLanguage(sourceLanguage) || !isEditionLanguage(targetLanguage) || sourceLanguage === targetLanguage) return null;
  if (format !== 'md' && format !== 'txt') return null;
  if (typeof byteLength !== 'number' || !Number.isSafeInteger(byteLength) || byteLength <= 0) return null;
  if (typeof objectKey !== 'string' || objectKey.length > 2048) return null;
  const source = sourceDocumentId.toLowerCase();
  // Only the worker's own translation files can become a copy, never another key.
  const prefix = `${getS3Config().prefix}/document_translations_v1/`;
  if (!objectKey.startsWith(prefix) || !objectKey.includes(`/${source}/${targetLanguage}/`)
    || !objectKey.endsWith(`.${format}`) || objectKey.includes('..')) return null;
  return {
    userId, sourceDocumentId: source, sourceLanguage, targetLanguage,
    documentId: documentId.toLowerCase(), objectKey, byteLength, format,
  };
}

/** The stored groups, read as the preferences route reads them (old pairs included). */
function groupsFrom(data: Record<string, unknown>): LanguageEditionGroup[] {
  return Array.isArray(data.languageEditions)
    ? normalizeLanguageEditions(data.languageEditions)
    : languageEditionsFromPairs(data.editionPairs);
}

/**
 * Changes only the owner's `languageEditions` preference, leaving every other
 * preference and the client's write clock as they are.
 */
export async function updateLanguageEditions(
  userId: string,
  change: (groups: LanguageEditionGroup[]) => LanguageEditionGroup[],
): Promise<LanguageEditionGroup[]> {
  let next: LanguageEditionGroup[] = [];
  await changePreferences(userId, (row) => {
    const data = parseStoredPreferences(row?.dataJson);
    const current = groupsFrom(data);
    next = change(current);
    if (row && JSON.stringify(next) === JSON.stringify(current) && Array.isArray(data.languageEditions)) return null;
    delete data.editionPairs;
    data.languageEditions = next;
    return { data, clientUpdatedAtMs: Number(row?.clientUpdatedAtMs ?? 0) };
  });
  return next;
}

export async function readLanguageEditions(userId: string): Promise<LanguageEditionGroup[]> {
  return groupsFrom(await readStoredPreferences(userId));
}

/**
 * The worker finished a copy: copy its file into the library as an ordinary
 * text document in the target language, beside its source's folder, and
 * record it in the source's language-edition group. Repeating it is harmless:
 * the same text is the same document.
 */
export async function registerTranslatedCopy(input: TranslatedCopyRegistration): Promise<BaseDocument> {
  const [source] = await db.select({
    name: documents.name,
    folderId: documents.folderId,
    author: documents.author,
  }).from(documents).where(and(eq(documents.id, input.sourceDocumentId), eq(documents.userId, input.userId))).limit(1);
  if (!source) throw new ApiRequestError(404, 'DOCUMENT_NOT_FOUND', 'The source document is no longer in the library.');
  const name = translatedCopyName(source.name, input.targetLanguage, input.format);
  const stored = await withDocumentBlobLease(input.documentId, async () => {
    const size = await ensureVerifiedDocumentBlob({
      documentId: input.documentId,
      namespace: null,
      expectedSize: input.byteLength,
      copy: (ifNoneMatch) => copyObjectKeyToDocument(
        input.objectKey, input.documentId, null, documentContentType(name), ifNoneMatch ? { ifNoneMatch: true } : undefined,
      ),
    });
    // The same copy made again keeps its row, its audio and its reading position.
    const [existing] = await db.select({ lastModified: documents.lastModified }).from(documents)
      .where(and(eq(documents.id, input.documentId), eq(documents.userId, input.userId))).limit(1);
    return registerUploadedDocument({
      documentId: input.documentId,
      userId: input.userId,
      namespace: null,
      name,
      type: 'html',
      size,
      lastModified: existing ? Number(existing.lastModified) : Date.now(),
      folderId: source.folderId ?? null,
      author: source.author,
      language: input.targetLanguage,
    });
  });
  await updateLanguageEditions(input.userId, (groups) => rememberTranslatedCopy(groups, {
    sourceId: input.sourceDocumentId,
    sourceLanguage: input.sourceLanguage,
    copyId: stored.id,
    copyLanguage: input.targetLanguage,
    newGroupId: randomUUID(),
  }));
  return stored;
}

/**
 * The group of a document with members that are no longer in the library
 * taken out (and saved that way), so a deleted copy can be made again.
 */
export async function currentEditionGroup(userId: string, documentId: string): Promise<{
  group: LanguageEditionGroup | null;
  documents: Map<string, { id: string; name: string; type: string; language: string | null }>;
}> {
  let groups = await readLanguageEditions(userId);
  let group = editionGroupOf(groups, documentId);
  const ids = group?.members.map((member) => member.documentId) ?? [];
  type Row = { id: string; name: string; type: string; language: string | null };
  const rows: Row[] = ids.length === 0 ? [] : await db.select({
    id: documents.id, name: documents.name, type: documents.type, language: documents.language,
  }).from(documents).where(and(eq(documents.userId, userId), inArray(documents.id, ids)));
  const found = new Map(rows.map((row) => [row.id, row]));
  const missing = ids.filter((id) => !found.has(id));
  if (missing.length > 0) {
    groups = await updateLanguageEditions(userId, (current) => missing.reduce((next, id) => forgetEdition(next, id), current));
    group = editionGroupOf(groups, documentId);
  }
  return { group, documents: found };
}
