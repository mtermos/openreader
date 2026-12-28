import { createHash } from 'node:crypto';
import { documentTranslationCreateSchema } from '../api/schemas';
import { getTranslationBrokerConfig } from '../infrastructure/credential-broker-config';
import { isNotFound } from '../infrastructure/storage';
import { TranslatorDownloadingError, translateText, type TranslateTextInput } from '../inference/translation/translator';
import type {
  DocumentTranslationJobRequest,
  DocumentTranslationJobResult,
  DocumentTranslationProgress,
} from '../operations/contracts';
import type { JobExecution } from '../operations/types';
import { documentTranslationArtifactPrefix } from '../storage/artifact-addressing';
import type { JobHandlerContext } from './context';
import {
  buildTranslatedCopy,
  isTranslatable,
  sourceParagraphs,
  translationChunks,
  type CopyFormat,
  type CopyParagraph,
} from './document-translation-text';
import { readPersistedTtsPlaybackPlanSegments } from './playback/plan';
import { readPlaybackOutline } from './playback/outline';

/** Progress reaches the reader about once a second. */
const PROGRESS_INTERVAL_MS = 1_000;
/** A restart picks up from the last checkpoint instead of the first paragraph. */
const CHECKPOINT_INTERVAL_MS = 15_000;
/** How long one translator call waits for a first download before reporting its progress. */
const DOWNLOAD_POLL_MS = 1_000;
const BROKER_TIMEOUT_MS = 60_000;

export type TranslatedCopyRegistration = {
  userId: string;
  sourceDocumentId: string;
  sourceLanguage: DocumentTranslationJobRequest['sourceLanguage'];
  targetLanguage: DocumentTranslationJobRequest['targetLanguage'];
  documentId: string;
  objectKey: string;
  byteLength: number;
  format: CopyFormat;
};

export interface DocumentTranslationDeps {
  translate(input: TranslateTextInput): Promise<string>;
  /** The app registers the copy and records it beside its source. */
  register(registration: TranslatedCopyRegistration, signal?: AbortSignal): Promise<void>;
  now(): number;
}

async function registerWithApp(registration: TranslatedCopyRegistration, signal?: AbortSignal): Promise<void> {
  const config = getTranslationBrokerConfig();
  const timeout = AbortSignal.timeout(Math.max(config.timeoutMs, BROKER_TIMEOUT_MS));
  const response = await fetch(config.url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.token}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(registration),
    cache: 'no-store',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  await response.body?.cancel().catch(() => undefined);
  if (!response.ok) throw new Error(`Translation broker rejected the copy (${response.status})`);
}

const defaultDeps: DocumentTranslationDeps = {
  translate: (input) => translateText(input),
  register: registerWithApp,
  now: () => Date.now(),
};

export class DocumentTranslationError extends Error {
  readonly retryable = false;
  constructor(readonly code: string, message: string) {
    super(message);
    this.name = 'DocumentTranslationError';
  }
}

type Checkpoint = { schemaVersion: 1; planObjectKey: string; translator: string; sourceLanguage: string; translated: string[] };

/**
 * Makes one translated copy: reads the source's plan, translates it paragraph
 * by paragraph with the built-in translator, writes the copy's file, and has
 * the app register it. A checkpoint every few seconds lets a redelivered job
 * continue where the last one stopped. A cancel ends the run within one
 * heartbeat; the translator stops between sentences.
 */
export function createDocumentTranslationHandler(input: JobHandlerContext, deps: DocumentTranslationDeps = defaultDeps) {
  return async function runDocumentTranslation(
    payload: DocumentTranslationJobRequest,
    queueWaitMs: number,
    hooks?: JobExecution<DocumentTranslationProgress>,
  ): Promise<DocumentTranslationJobResult> {
    const request = documentTranslationCreateSchema.parse(payload);
    const startedAt = deps.now();
    const signal = hooks?.signal;
    const planPrefix = `${input.s3Prefix}/tts_playback_plan_v1/${request.sourceDocumentId.toLowerCase()}/`;
    if (!request.planObjectKey.startsWith(planPrefix)) {
      throw new DocumentTranslationError('TRANSLATION_SOURCE_INVALID', 'The plan does not belong to this document.');
    }
    const segments = await readPersistedTtsPlaybackPlanSegments(input.storage, request.planObjectKey);
    if (!segments) throw new DocumentTranslationError('TRANSLATION_SOURCE_UNAVAILABLE', 'The document\'s reading plan is no longer stored. Open it and try again.');
    const outline = await readPlaybackOutline(input.storage, request.planObjectKey) ?? [];
    const source = sourceParagraphs(segments as Parameters<typeof sourceParagraphs>[0], outline, request.title);
    if (source.length === 0) throw new DocumentTranslationError('TRANSLATION_SOURCE_EMPTY', 'This document has no text to translate.');

    const prefix = documentTranslationArtifactPrefix({ ...request, prefix: input.s3Prefix });
    const planHash = createHash('sha256').update(request.planObjectKey).digest('hex').slice(0, 32);
    const checkpointKey = `${prefix}${planHash}.partial.json`;
    const translated = (await readCheckpoint(checkpointKey, request)).slice(0, source.length);

    let lastProgressAt = 0;
    const progress = async (next: Omit<DocumentTranslationProgress, 'totalParagraphs'>, force = false) => {
      const now = deps.now();
      if (!force && now - lastProgressAt < PROGRESS_INTERVAL_MS) return;
      lastProgressAt = now;
      await hooks?.onProgress?.({ ...next, totalParagraphs: source.length });
    };
    let lastCheckpointAt = deps.now();
    const checkpoint = async () => {
      lastCheckpointAt = deps.now();
      const body: Checkpoint = { schemaVersion: 1, planObjectKey: request.planObjectKey, translator: request.translator, sourceLanguage: request.sourceLanguage, translated };
      await input.storage.putObject(checkpointKey, Buffer.from(JSON.stringify(body)), 'application/json', signal);
    };

    const translateChunk = async (text: string): Promise<string> => {
      for (;;) {
        signal?.throwIfAborted();
        try {
          return await deps.translate({
            text,
            translator: request.translator,
            source: request.sourceLanguage,
            target: request.targetLanguage,
            downloadWaitMs: DOWNLOAD_POLL_MS,
            signal,
          });
        } catch (error) {
          if (!(error instanceof TranslatorDownloadingError)) throw error;
          await progress({ phase: 'downloading_model', completedParagraphs: translated.length, ...error.progress });
        }
      }
    };
    const translateParagraph = async (paragraph: CopyParagraph): Promise<string> => {
      if (!isTranslatable(paragraph.text)) return paragraph.text;
      const parts: string[] = [];
      for (const chunk of translationChunks(paragraph.text)) parts.push(await translateChunk(chunk));
      const text = parts.join(' ').replace(/\s+/gu, ' ').trim();
      // An empty answer would drop the paragraph and shift every one after it.
      return text || paragraph.text;
    };

    await progress({ phase: 'translating', completedParagraphs: translated.length }, true);
    const computeStartedAt = deps.now();
    for (let index = translated.length; index < source.length; index += 1) {
      translated.push(await translateParagraph(source[index]));
      await progress({ phase: 'translating', completedParagraphs: translated.length });
      if (deps.now() - lastCheckpointAt >= CHECKPOINT_INTERVAL_MS && translated.length < source.length) await checkpoint();
    }
    const computeMs = deps.now() - computeStartedAt;

    await progress({ phase: 'saving', completedParagraphs: source.length }, true);
    const copy = buildTranslatedCopy(source.map((paragraph, index) => ({ heading: paragraph.heading, text: translated[index] })));
    const objectKey = `${prefix}${planHash}-${hooks ? `${hooks.opId}-${hooks.attempt}` : 'local'}.${copy.format}`;
    await hooks?.assertActive();
    await input.storage.putObject(objectKey, copy.bytes, copy.format === 'md' ? 'text/markdown; charset=utf-8' : 'text/plain; charset=utf-8', signal);
    try {
      await deps.register({
        userId: request.userId,
        sourceDocumentId: request.sourceDocumentId.toLowerCase(),
        sourceLanguage: request.sourceLanguage,
        targetLanguage: request.targetLanguage,
        documentId: copy.documentId,
        objectKey,
        byteLength: copy.bytes.byteLength,
        format: copy.format,
      }, signal);
    } catch (error) {
      // The finished text stays checkpointed, so the retry only registers it.
      await checkpoint().catch(() => undefined);
      throw error;
    }
    // The app has its own copy now; the working files are no longer needed.
    await Promise.all([objectKey, checkpointKey].map((key) => input.storage.deleteObject(key).catch(() => undefined)));
    input.logger?.info?.({
      sourceDocumentId: request.sourceDocumentId,
      target: request.targetLanguage,
      paragraphs: source.length,
      computeMs,
      paragraphsPerSecond: computeMs > 0 ? Math.round((source.length / computeMs) * 100_000) / 100 : null,
    }, 'translation.copy.completed');
    return {
      documentId: copy.documentId,
      paragraphs: source.length,
      format: copy.format,
      timing: { queueWaitMs, computeMs: deps.now() - startedAt },
    };
  };

  async function readCheckpoint(key: string, request: DocumentTranslationJobRequest): Promise<string[]> {
    try {
      const parsed = JSON.parse(Buffer.from(await input.storage.readObject(key)).toString('utf8')) as Partial<Checkpoint>;
      if (parsed.schemaVersion !== 1 || parsed.planObjectKey !== request.planObjectKey
        || parsed.translator !== request.translator || parsed.sourceLanguage !== request.sourceLanguage || !Array.isArray(parsed.translated)
        || !parsed.translated.every((text) => typeof text === 'string' && text.trim())) return [];
      return parsed.translated;
    } catch (error) {
      if (isNotFound(error) || error instanceof SyntaxError) return [];
      throw error;
    }
  }
}
