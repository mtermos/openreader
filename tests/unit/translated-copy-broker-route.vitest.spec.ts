import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { eq } from 'drizzle-orm';
import { NextRequest } from 'next/server';
import { db } from '@openreader/database';
import { documents, userPreferences } from '@openreader/database/schema';
import { user } from '@openreader/database/schema-auth-sqlite';

const hoisted = vi.hoisted(() => ({
  ensureVerifiedDocumentBlob: vi.fn(async (input: { expectedSize: number }) => input.expectedSize),
  enqueueDocumentPreview: vi.fn(async () => undefined),
}));

vi.mock('@/lib/server/documents/finalize-upload', () => ({ ensureVerifiedDocumentBlob: hoisted.ensureVerifiedDocumentBlob }));
vi.mock('@/lib/server/documents/blob-lease', () => ({
  withDocumentBlobLease: vi.fn(async (_documentId: string, fn: () => Promise<unknown>) => fn()),
}));
vi.mock('@/lib/server/documents/previews', () => ({ enqueueDocumentPreview: hoisted.enqueueDocumentPreview }));
vi.mock('@/lib/server/storage/s3', async (importOriginal) => ({
  ...await importOriginal<typeof import('@/lib/server/storage/s3')>(),
  getS3Config: vi.fn(() => ({ prefix: 'openreader', bucket: 'test' })),
}));

import { POST } from '@/app/api/internal/compute/translations/route';
import { translatedCopyName } from '@/lib/server/documents/translated-copies';

const TOKEN = 'unit-translation-broker-token';
const sourceId = 'a'.repeat(64);
const copyId = 'b'.repeat(64);
let userId = '';
let previousToken: string | undefined;

const registration = (overrides: Record<string, unknown> = {}) => ({
  userId,
  sourceDocumentId: sourceId,
  sourceLanguage: 'fr',
  targetLanguage: 'ar',
  documentId: copyId,
  objectKey: `openreader/document_translations_v1/${'c'.repeat(32)}/${sourceId}/ar/${'d'.repeat(32)}-op-1.txt`,
  byteLength: 120,
  format: 'txt',
  ...overrides,
});

function brokerRequest(body: unknown, token: string | null = TOKEN): NextRequest {
  return new NextRequest('http://localhost/api/internal/compute/translations', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
}

describe('translated copy broker route', () => {
  beforeEach(async () => {
    previousToken = process.env.COMPUTE_CREDENTIAL_BROKER_TOKEN;
    process.env.COMPUTE_CREDENTIAL_BROKER_TOKEN = TOKEN;
    userId = `copy-${randomUUID()}`;
    await db.insert(user).values({ id: userId, name: userId, email: `${userId}@example.test` });
    await db.insert(documents).values({
      id: sourceId, userId, name: 'Le Livre.epub', type: 'epub', size: 10, lastModified: 1, filePath: sourceId, language: 'fr',
    });
  });

  afterEach(async () => {
    if (previousToken === undefined) delete process.env.COMPUTE_CREDENTIAL_BROKER_TOKEN;
    else process.env.COMPUTE_CREDENTIAL_BROKER_TOKEN = previousToken;
    await db.delete(user).where(eq(user.id, userId));
  });

  test('only the worker can register a copy, and only from its translation files', async () => {
    expect((await POST(brokerRequest(registration(), null))).status).toBe(401);
    expect((await POST(brokerRequest(registration(), 'wrong-token'))).status).toBe(401);
    for (const bad of [
      { objectKey: `openreader/documents_v1/${sourceId}` },
      { objectKey: `openreader/document_translations_v1/x/${'e'.repeat(64)}/ar/y.txt` },
      { objectKey: `openreader/document_translations_v1/x/${sourceId}/en/y.txt` },
      { targetLanguage: 'fr' },
      { targetLanguage: 'de' },
      { format: 'pdf' },
      { byteLength: 0 },
    ]) {
      expect((await POST(brokerRequest(registration(bad)))).status).toBe(400);
    }
    expect(hoisted.ensureVerifiedDocumentBlob).not.toHaveBeenCalled();
  });

  test('a copy becomes a document in the target language and joins its source', async () => {
    await db.insert(userPreferences).values({
      userId,
      dataJson: JSON.stringify({ voiceSpeed: 1.2, editionPairs: [] }),
      clientUpdatedAtMs: 77,
    });
    const response = await POST(brokerRequest(registration()));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ documentId: copyId });
    const [copy] = await db.select().from(documents).where(eq(documents.id, copyId));
    expect(copy).toMatchObject({ userId, name: 'Le Livre (العربية).txt', type: 'html', language: 'ar', size: 120 });

    const [stored] = await db.select().from(userPreferences).where(eq(userPreferences.userId, userId));
    const data = JSON.parse(stored.dataJson);
    expect(stored.clientUpdatedAtMs).toBe(77);
    expect(data.voiceSpeed).toBe(1.2);
    expect(data.editionPairs).toBeUndefined();
    expect(data.languageEditions).toHaveLength(1);
    expect(data.languageEditions[0].members).toEqual([
      { documentId: sourceId, language: 'fr', translatedFrom: null },
      { documentId: copyId, language: 'ar', translatedFrom: sourceId },
    ]);

    // The same copy registered again keeps its row and its group.
    expect((await POST(brokerRequest(registration()))).status).toBe(200);
    const [again] = await db.select().from(documents).where(eq(documents.id, copyId));
    expect(again.lastModified).toBe(copy.lastModified);
  });

  test('a preference saved while the copy is being recorded is kept', async () => {
    await db.insert(userPreferences).values({ userId, dataJson: JSON.stringify({ voiceSpeed: 1 }), clientUpdatedAtMs: 1, updatedAt: 1 });
    // A tab saves between this write's read and its update.
    const prepare = Database.prototype.prepare;
    let interleaved = false;
    const spy = vi.spyOn(Database.prototype, 'prepare').mockImplementation(function (this: Database.Database, sql: string) {
      if (!interleaved && /^(insert into|update) "user_preferences"/i.test(sql)) {
        interleaved = true;
        const save = prepare.call(this, 'update user_preferences set data_json = ?, updated_at = updated_at + 1 where user_id = ?') as Database.Statement<unknown[]>;
        save.run(JSON.stringify({ voiceSpeed: 1.5 }), userId);
      }
      return prepare.call(this, sql);
    } as typeof prepare);
    try {
      expect((await POST(brokerRequest(registration()))).status).toBe(200);
    } finally { spy.mockRestore(); }

    expect(interleaved).toBe(true);
    const [stored] = await db.select().from(userPreferences).where(eq(userPreferences.userId, userId));
    const data = JSON.parse(stored.dataJson);
    expect(data.voiceSpeed).toBe(1.5);
    expect(data.languageEditions).toHaveLength(1);
  });

  test('a source that left the library is reported, not recreated', async () => {
    await db.delete(documents).where(eq(documents.id, sourceId));
    expect((await POST(brokerRequest(registration()))).status).toBe(404);
  });

  test('a copy is named for its language, in that language', () => {
    expect(translatedCopyName('Le Livre (English).md', 'fr', 'md')).toBe('Le Livre (Français).md');
    expect(translatedCopyName('book.pdf', 'en', 'txt')).toBe('book (English).txt');
  });
});
