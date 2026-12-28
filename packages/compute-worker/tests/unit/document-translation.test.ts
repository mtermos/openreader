import { describe, expect, test, vi } from 'vitest';
import { playbackOutlineKey, type OutlineEntry } from '@openreader/tts/chapters';
import type { ArtifactStorage } from '../../src/infrastructure/storage';
import { TranslatorDownloadingError } from '../../src/inference/translation/translator';
import {
  buildTranslatedCopy,
  copyBlockCount,
  isTranslatable,
  sourceParagraphs,
  translationChunks,
} from '../../src/jobs/document-translation-text';
import { createDocumentTranslationHandler, DocumentTranslationError, type TranslatedCopyRegistration } from '../../src/jobs/document-translation';
import type { DocumentTranslationJobRequest, DocumentTranslationProgress } from '../../src/operations/contracts';
import { buildDocumentTranslationOperationKey, documentTranslationSubjectFromOperationKey } from '../../src/operations/keys';

const sourceId = 'a'.repeat(64);
const html = (ordinal: number, block: string, text: string) => ({ ordinal, segmentKey: `s-${ordinal}`, text, locator: { readerType: 'html' as const, location: block } });

describe('translated copy text', () => {
  const segments = [
    html(0, 'b-0001', 'Chapitre un'),
    html(1, 'b-0002', 'Je m’appelle Jessica.'),
    html(2, 'b-0002', 'J’ai treize ans.'),
    html(3, 'b-0003', '* * *'),
    html(4, 'b-0004', 'Chapitre deux'),
    html(5, 'b-0005', '1. Lundi, je retourne à l’école.'),
  ];
  const outline: OutlineEntry[] = [
    { title: 'Chapitre un', depth: 0, target: { readerType: 'html', location: 'b-0001' } },
    { title: 'Chapitre deux', depth: 0, target: { readerType: 'html', location: 'b-0004' } },
  ];

  test('each plan paragraph is one block, and a chapter that names itself is a heading', () => {
    expect(sourceParagraphs(segments, outline, 'Livre')).toEqual([
      { text: 'Chapitre un', heading: 1 },
      { text: 'Je m’appelle Jessica. J’ai treize ans.', heading: null },
      { text: '* * *', heading: null },
      { text: 'Chapitre deux', heading: 1 },
      { text: '1. Lundi, je retourne à l’école.', heading: null },
    ]);
    // Without an outline nothing is a heading.
    expect(sourceParagraphs(segments, [], 'Livre').every((paragraph) => paragraph.heading === null)).toBe(true);
  });

  test('Markdown keeps headings, and a line that looks like a list or rule stays a paragraph', () => {
    const copy = buildTranslatedCopy([
      { text: 'Chapter one', heading: 1 },
      { text: 'My name is Jessica.\nI am thirteen.', heading: null },
      { text: '* * *', heading: null },
      { text: '1. Monday, I go back to school.', heading: null },
      { text: '# not a heading', heading: null },
    ]);
    expect(copy.format).toBe('md');
    expect(copy.text.startsWith('# Chapter one\n\nMy name is Jessica. I am thirteen.\n\n')).toBe(true);
    expect(copy.text.endsWith('\n')).toBe(true);
    expect(copyBlockCount(copy.text, 'md')).toBe(5);
    expect(copy.documentId).toMatch(/^[a-f0-9]{64}$/);
  });

  test('a copy without headings is plain text, Arabic kept as written', () => {
    const copy = buildTranslatedCopy([
      { text: 'اسمي جيسيكا.', heading: null },
      { text: 'اليوم هو السبت.', heading: null },
    ]);
    expect(copy.format).toBe('txt');
    expect(copy.text).toBe('اسمي جيسيكا.\n\nاليوم هو السبت.\n');
    expect(() => buildTranslatedCopy([{ text: '  ', heading: null }])).toThrow('empty');
  });

  test('only text with letters is translated, in pieces the translator accepts', () => {
    expect(isTranslatable('* * *')).toBe(false);
    expect(isTranslatable('١٢')).toBe(false);
    expect(isTranslatable('Bonjour')).toBe(true);
    const long = Array.from({ length: 30 }, (_, index) => `Phrase numéro ${index} est ici.`).join(' ');
    const chunks = translationChunks(long, 200);
    expect(chunks.every((chunk) => chunk.length <= 200)).toBe(true);
    expect(chunks.join(' ')).toBe(long);
  });

  test('one operation per owner, source and language', () => {
    const key = buildDocumentTranslationOperationKey({ storageUserId: 'owner', sourceDocumentId: sourceId.toUpperCase(), targetLanguage: 'ar' });
    expect(documentTranslationSubjectFromOperationKey(key)).toEqual({ kind: 'document_translation', storageUserId: 'owner', documentId: sourceId, language: 'ar' });
    expect(documentTranslationSubjectFromOperationKey('model_download|v1|kokoro')).toBeNull();
  });
});

function memoryStorage(initial: Record<string, string>) {
  const objects = new Map(Object.entries(initial).map(([key, value]) => [key, Buffer.from(value)]));
  const storage = {
    readObject: vi.fn(async (key: string) => {
      const value = objects.get(key);
      if (!value) throw Object.assign(new Error('missing'), { name: 'NoSuchKey' });
      return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
    }),
    putObject: vi.fn(async (key: string, body: Buffer) => { objects.set(key, Buffer.from(body)); }),
    deleteObject: vi.fn(async (key: string) => { objects.delete(key); }),
  } as unknown as ArtifactStorage;
  return { storage, objects };
}

describe('document translation job', () => {
  const planObjectKey = `test/tts_playback_plan_v1/${sourceId}/plan.json`;
  const plan = JSON.stringify({
    schemaVersion: 1,
    segments: [html(0, 'b-0001', 'Bonjour.'), html(1, 'b-0001', 'Ça va ?'), html(2, 'b-0002', '* * *'), html(3, 'b-0003', 'Au revoir.')],
  });
  const request: DocumentTranslationJobRequest = {
    userId: 'reader', storageUserId: 'reader', sourceDocumentId: sourceId,
    translator: 'opus-mt', sourceLanguage: 'fr', targetLanguage: 'en', planObjectKey, title: 'text.txt',
  };
  const hooks = (progress: DocumentTranslationProgress[]) => ({
    opId: 'op-1', attempt: 1,
    onProgress: vi.fn(async (next: DocumentTranslationProgress) => { progress.push(next); }),
    assertActive: vi.fn(async () => undefined),
  });

  test('translates paragraph by paragraph, registers the copy, and removes its working files', async () => {
    const { storage, objects } = memoryStorage({ [planObjectKey]: plan });
    const registered: TranslatedCopyRegistration[] = [];
    const translate = vi.fn(async ({ text }: { text: string }) => `EN(${text})`);
    const run = createDocumentTranslationHandler({ storage, s3Prefix: 'test' } as never, {
      translate,
      register: async (registration) => {
        registered.push(registration);
        expect(Buffer.from(objects.get(registration.objectKey)!).toString('utf8')).toBe('EN(Bonjour. Ça va ?)\n\n* * *\n\nEN(Au revoir.)\n');
      },
      now: () => 0,
    });
    const progress: DocumentTranslationProgress[] = [];
    const result = await run(request, 3, hooks(progress) as never);
    expect(translate).toHaveBeenCalledTimes(2);
    expect(result).toMatchObject({ paragraphs: 3, format: 'txt', documentId: registered[0].documentId });
    expect(registered[0]).toMatchObject({ userId: 'reader', sourceDocumentId: sourceId, sourceLanguage: 'fr', targetLanguage: 'en', format: 'txt' });
    expect(registered[0].objectKey).toMatch(/^test\/document_translations_v1\/[a-f0-9]{32}\/a{64}\/en\/[a-f0-9]{32}-op-1-1\.txt$/);
    expect(progress[0]).toEqual({ phase: 'translating', completedParagraphs: 0, totalParagraphs: 3 });
    expect(progress.at(-1)).toEqual({ phase: 'saving', completedParagraphs: 3, totalParagraphs: 3 });
    expect([...objects.keys()]).toEqual([planObjectKey]);
  });

  test('a first use reports the translator download, then continues', async () => {
    const { storage } = memoryStorage({ [planObjectKey]: plan });
    let calls = 0;
    const run = createDocumentTranslationHandler({ storage, s3Prefix: 'test' } as never, {
      translate: async ({ text }) => {
        calls += 1;
        if (calls === 1) throw new TranslatorDownloadingError({ downloadedBytes: 5, totalBytes: 10 });
        return `EN(${text})`;
      },
      register: async () => undefined,
      now: (() => { let clock = 0; return () => (clock += 2_000); })(),
    });
    const progress: DocumentTranslationProgress[] = [];
    await run(request, 0, hooks(progress) as never);
    expect(progress).toContainEqual({ phase: 'downloading_model', completedParagraphs: 0, totalParagraphs: 3, downloadedBytes: 5, totalBytes: 10 });
  });

  test('a redelivery resumes from the checkpoint the failed registration left', async () => {
    const { storage, objects } = memoryStorage({ [planObjectKey]: plan });
    const translate = vi.fn(async ({ text }: { text: string }) => `EN(${text})`);
    const failing = createDocumentTranslationHandler({ storage, s3Prefix: 'test' } as never, {
      translate,
      register: async () => { throw new Error('app offline'); },
      now: () => 0,
    });
    await expect(failing(request, 0, hooks([]) as never)).rejects.toThrow('app offline');
    expect([...objects.keys()].some((key) => key.endsWith('.partial.json'))).toBe(true);
    translate.mockClear();
    const register = vi.fn(async () => undefined);
    const retry = createDocumentTranslationHandler({ storage, s3Prefix: 'test' } as never, { translate, register, now: () => 0 });
    await retry(request, 0, hooks([]) as never);
    expect(translate).not.toHaveBeenCalled();
    expect(register).toHaveBeenCalledTimes(1);
  });

  test('refuses a plan of another document', async () => {
    const { storage } = memoryStorage({});
    const run = createDocumentTranslationHandler({ storage, s3Prefix: 'test' } as never, {
      translate: async () => '', register: async () => undefined, now: () => 0,
    });
    await expect(run({ ...request, planObjectKey: `test/tts_playback_plan_v1/${'b'.repeat(64)}/plan.json` }, 0))
      .rejects.toBeInstanceOf(DocumentTranslationError);
  });

  test('a chapter heading in the outline makes a Markdown copy', async () => {
    const { storage } = memoryStorage({
      [planObjectKey]: JSON.stringify({ schemaVersion: 1, segments: [html(0, 'b-0001', 'Chapitre un'), html(1, 'b-0002', 'Bonjour.')] }),
      [playbackOutlineKey(planObjectKey)]: JSON.stringify({ schemaVersion: 1, outline: [{ title: 'Chapitre un', depth: 0, target: { readerType: 'html', location: 'b-0001' } }] }),
    });
    const register = vi.fn(async (_registration: TranslatedCopyRegistration) => undefined);
    const run = createDocumentTranslationHandler({ storage, s3Prefix: 'test' } as never, {
      translate: async ({ text }) => (text === 'Chapitre un' ? 'Chapter one' : 'Hello.'), register, now: () => 0,
    });
    expect(await run(request, 0)).toMatchObject({ format: 'md', paragraphs: 2 });
    expect(register.mock.calls[0][0].objectKey.endsWith('-local.md')).toBe(true);
  });
});
