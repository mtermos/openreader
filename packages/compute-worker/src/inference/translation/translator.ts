/**
 * The built-in offline translator between English, French and Arabic, with
 * the small Opus-MT models or the larger NLLB-200. Models download on first
 * use and run on their own thread, one sentence piece at a time, so a closed
 * request stops between pieces.
 */

import { LRUCache } from 'lru-cache';
import type { ModelDownloadProgress } from '../model-download';
import { ensureTranslatorModel, translatorDownloadProgress, translatorModelDir } from './model-files';
import {
  joinTranslation,
  splitTranslationText,
  TRANSLATION_TEXT_MAX_CHARS,
  translationSteps,
  type OfflineTranslator,
  type TranslationLanguage,
  type TranslationStep,
  type TranslatorModelId,
} from './text';
import { translatePieceOnThread } from './translation-thread';

/** The model is still downloading after the caller's wait; the download carries on. */
export class TranslatorDownloadingError extends Error {
  readonly code = 'TRANSLATOR_DOWNLOADING';
  constructor(readonly progress: ModelDownloadProgress) {
    super('The translator is still downloading.');
    this.name = 'TranslatorDownloadingError';
  }
}

export interface TranslateTextInput {
  text: string;
  translator: OfflineTranslator;
  source: TranslationLanguage;
  target: TranslationLanguage;
  /** How long to wait for a first download before reporting progress instead. */
  downloadWaitMs?: number;
  signal?: AbortSignal;
}

export interface TranslatorDeps {
  ensureModel(model: TranslatorModelId): Promise<void>;
  downloadProgress(model: TranslatorModelId): ModelDownloadProgress | null;
  translatePiece(step: TranslationStep, text: string): Promise<string>;
}

const defaultDeps: TranslatorDeps = {
  ensureModel: (model) => ensureTranslatorModel(model),
  downloadProgress: (model) => translatorDownloadProgress(model),
  translatePiece: (step, text) => translatePieceOnThread({ ...step, modelDir: translatorModelDir(step.model), text }),
};

// Sentences repeat across a reader's requests (side by side, then save); keep recent ones.
const pieces = new LRUCache<string, string>({ max: 2_000 });

/** True once the model is ready, false if it is still downloading after `waitMs`. */
async function ready(model: TranslatorModelId, waitMs: number, deps: TranslatorDeps): Promise<boolean> {
  const download = deps.ensureModel(model);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const done = await Promise.race([
    download.then(() => true),
    new Promise<false>((resolve) => { timer = setTimeout(() => resolve(false), waitMs); }),
  ]).finally(() => clearTimeout(timer));
  // A download that fails later surfaces to the next caller, not as an unhandled rejection.
  if (!done) download.catch(() => undefined);
  return done;
}

export async function translateText(input: TranslateTextInput, deps: TranslatorDeps = defaultDeps): Promise<string> {
  const text = input.text.trim();
  if (!text || text.length > TRANSLATION_TEXT_MAX_CHARS) throw new RangeError('Translation text is empty or too long');
  const steps = translationSteps(input.translator, input.source, input.target);
  const waitMs = input.downloadWaitMs ?? 30_000;
  // Both models of a pivot start downloading together.
  const settled = await Promise.all(steps.map(({ model }) => ready(model, waitMs, deps)));
  if (settled.includes(false)) {
    const progress = steps.map(({ model }) => deps.downloadProgress(model)).filter((entry) => entry !== null);
    throw new TranslatorDownloadingError({
      downloadedBytes: progress.reduce((sum, entry) => sum + entry.downloadedBytes, 0),
      totalBytes: progress.reduce((sum, entry) => sum + entry.totalBytes, 0),
    });
  }
  let paragraphs = splitTranslationText(text);
  for (const step of steps) {
    const next: string[][] = [];
    for (const paragraph of paragraphs) {
      const out: string[] = [];
      for (const piece of paragraph) {
        input.signal?.throwIfAborted();
        const key = `${step.model}\u0000${step.source}>${step.target}\u0000${piece}`;
        let translated = pieces.get(key);
        if (translated === undefined) {
          translated = await deps.translatePiece(step, piece);
          pieces.set(key, translated);
        }
        out.push(translated);
      }
      next.push(out);
    }
    paragraphs = next;
  }
  return joinTranslation(paragraphs);
}
