/**
 * The built-in translator's models, pinned and downloaded on first use into
 * `DOCSTORE_DIR/model`. Each is a quantized encoder and merged decoder converted
 * to ONNX by Xenova. Nothing here is committed.
 *
 * - Opus-MT (Helsinki-NLP, Apache-2.0): one small model per language pair.
 * - NLLB-200 distilled 600M (Meta, CC-BY-NC-4.0, so not for commercial use):
 *   one large model for every pair.
 */

import path from 'node:path';
import { DOCSTORE_DIR } from '../../infrastructure/platform';
import {
  ensurePinnedModelFiles,
  type ModelDownloadProgress,
  type ModelDownloadProgressHandler,
  type ModelFetch,
  type PinnedModelFile,
} from '../model-download';
import type { TranslatorModelId } from './text';

type Pin = [path: string, size: number, sha256: string];

interface TranslatorModel {
  /** Its directory, which is also its progress label. */
  dir: string;
  repo: string;
  revision: string;
  name: string;
  pins: readonly Pin[];
}

const MODELS: Record<TranslatorModelId, TranslatorModel> = {
  'en-fr': {
    dir: 'opus-mt-en-fr',
    repo: 'Xenova/opus-mt-en-fr',
    revision: '28726206f80896b90035bd99cccd5cc1e151f916',
    name: 'English to French',
    pins: [
      ['config.json', 1_411, 'b522b73fcc86f77981349c1df2a2e041eed0dbcbea4acf2635019cf21d51ffc0'],
      ['generation_config.json', 293, 'f9a4824ec78c61b4a95afc43bbb6a9545a44ccf1c01d0963a286e799b9e7b256'],
      ['tokenizer.json', 5_637_839, '8391785c1a2139e7af4678571ccd8dc654ecbb72e4be186940f65d7c604f0246'],
      ['tokenizer_config.json', 280, 'eb8dfaa142fe03627c8d035415f56c46284b6ee4a16e54c6e8236928ac5a1170'],
      ['onnx/encoder_model_quantized.onnx', 50_090_398, '0a81bdba62f53223740a8c6c6f58e716eba8ea1f92dfa569caf27ed5e3b6a0f7'],
      ['onnx/decoder_model_merged_quantized.onnx', 57_381_512, '333b244bce16023df04541c8cf9fd60aec9b0569da393c4b831d561897b0bda8'],
    ],
  },
  'fr-en': {
    dir: 'opus-mt-fr-en',
    repo: 'Xenova/opus-mt-fr-en',
    revision: '6b166a182780e118c997879d0ad5be4b53671644',
    name: 'French to English',
    pins: [
      ['config.json', 1_411, '6c2851f154d7b88c7767e4fdcf8a5694a36a456bfa6cbcde1b13fdbade3b56f6'],
      ['generation_config.json', 293, 'f9a4824ec78c61b4a95afc43bbb6a9545a44ccf1c01d0963a286e799b9e7b256'],
      ['tokenizer.json', 5_637_839, '8391785c1a2139e7af4678571ccd8dc654ecbb72e4be186940f65d7c604f0246'],
      ['tokenizer_config.json', 280, 'bba9e6b1e3b9724d15ebacaf11eaac360c5ae3f4139bcdef0ee1610592eaa3fe'],
      ['onnx/encoder_model_quantized.onnx', 50_090_398, 'e727cb26ac6bf816394c49671af69c9ae5798868fed1e40849872415dffc1772'],
      ['onnx/decoder_model_merged_quantized.onnx', 57_381_512, '73bc7ac8e29c42e6f212ebcc29a2991d3646a04aabb642c0036aa54b40e4e1a9'],
    ],
  },
  'en-ar': {
    dir: 'opus-mt-en-ar',
    repo: 'Xenova/opus-mt-en-ar',
    revision: '034a684356c19021a187cda4d7f823298b913921',
    name: 'English to Arabic',
    pins: [
      ['config.json', 1_389, '8135d646cd810090349e8833b7ba593ac3b72d632f8858cb34925bdbcb6a1bea'],
      ['generation_config.json', 293, 'fb6be7759d385eea2d9f79f767fa80669e9ba74ba02de1db6ec9dbc950cf20f0'],
      ['tokenizer.json', 6_748_848, '109bb62e1c598287f5960616c869e15be54785a3c2906903dafe044241d50b61'],
      ['tokenizer_config.json', 282, '2ab016d442c2d3271a04547586a68322e9aedb65097349482d5374fe6d8abde2'],
      ['onnx/encoder_model_quantized.onnx', 51_773_854, '53c354d87ced44b39085fe8a46a25f09ea4578d442dbce9663f3977228f8a04e'],
      ['onnx/decoder_model_merged_quantized.onnx', 59_078_120, 'c0e553b0c26611780c70417c9b4c1ca7169e9cdb18ba9e649197efb017af9f02'],
    ],
  },
  'ar-en': {
    dir: 'opus-mt-ar-en',
    repo: 'Xenova/opus-mt-ar-en',
    revision: '09c7556866400dcc53562ba8d7035119e7d9a2c1',
    name: 'Arabic to English',
    pins: [
      ['config.json', 1_376, '451ee0da95b01fe58d78f05c47e9ad89f0a17a4c03dcecb389136a12248ef9aa'],
      ['generation_config.json', 293, '6e240dc18d20cceb870d47706c90126a801f246db6009f9e02171795e9f93772'],
      ['tokenizer.json', 6_734_647, '86c78b55d2428e4479e21ce4c27266f7c5e1d52bcabcadff29bfda77f6ad3200'],
      ['tokenizer_config.json', 280, '3d4d5af649635fabf681f0618849ada5b872f72d025d6297896d46ddf5ce3770'],
      ['onnx/encoder_model_quantized.onnx', 51_790_238, 'd9b0d612acff86cf87634b49bda566d1ef39b312837de549786ea18fecefc708'],
      ['onnx/decoder_model_merged_quantized.onnx', 59_094_632, 'cdb25ae736afe9d48035b0ea311ab4b25f315810fab7f3c6f6cb0d8d87af35fa'],
    ],
  },
  'nllb-200': {
    dir: 'nllb-200-distilled-600m',
    repo: 'Xenova/nllb-200-distilled-600M',
    revision: '261c31d1a5732c67cdd16d80e8d6088507c7ccea',
    name: 'NLLB-200',
    pins: [
      ['config.json', 873, '52f035acb54ac80e5ef7fe78d6967f8ddf8e8799f078d1a92a2c8168d8ff4a20'],
      ['generation_config.json', 189, '1ce846259ae04c572ae1863e358534bbc376ff3d3f100b1494feda6200b51de8'],
      ['tokenizer.json', 17_331_224, '8ac789ad7dabea44d41537822d48c516ba358374c51813e2cba78c006e150c94'],
      ['tokenizer_config.json', 544, 'ddf411c9f790d081e72de76bb8e8b714d74e160e61bc10c9bd8f56022dcd7fd7'],
      ['onnx/encoder_model_quantized.onnx', 419_120_483, '5cde664eacba07a62f198857ec6c06e09572b1ebb77c8137f1fa99ac604a3a28'],
      ['onnx/decoder_model_merged_quantized.onnx', 475_505_771, 'dd66608c2a4194e78f95548fa0e64f24302303698c5b09fa8e1f9e16ec00676b'],
    ],
  },
};

export function translatorModelDir(model: TranslatorModelId, root = path.join(DOCSTORE_DIR, 'model')): string {
  return path.join(root, MODELS[model].dir);
}

export function translatorModelFiles(model: TranslatorModelId): PinnedModelFile[] {
  const { name, pins } = MODELS[model];
  return pins.map(([file, size, sha256]) => ({ path: file, size, sha256, component: name }));
}

export function translatorDownloadBytes(model: TranslatorModelId): number {
  return MODELS[model].pins.reduce((sum, [, size]) => sum + size, 0);
}

const verified = new Set<string>();
const inflight = new Map<string, Promise<void>>();
const listeners = new Map<string, Set<ModelDownloadProgressHandler>>();
const latest = new Map<string, ModelDownloadProgress>();

/**
 * Makes one model's files present and verified. Concurrent callers share one
 * download, and the download has no caller's signal: a request that stops
 * waiting leaves it running for the next one.
 */
export async function ensureTranslatorModel(model: TranslatorModelId, options: {
  modelDir?: string;
  fetchImpl?: ModelFetch;
  onProgress?: ModelDownloadProgressHandler;
} = {}): Promise<void> {
  const modelDir = options.modelDir ?? translatorModelDir(model);
  const own = listeners.get(modelDir) ?? new Set<ModelDownloadProgressHandler>();
  listeners.set(modelDir, own);
  if (options.onProgress) {
    own.add(options.onProgress);
    const last = latest.get(modelDir);
    if (last) await options.onProgress(last);
  }
  let pending = inflight.get(modelDir);
  if (!pending) {
    pending = ensurePinnedModelFiles({
      label: MODELS[model].dir,
      baseUrl: `https://huggingface.co/${MODELS[model].repo}/resolve/${MODELS[model].revision}`,
      modelDir,
      files: translatorModelFiles(model),
      verified,
      fetchImpl: options.fetchImpl,
      onProgress: async (progress) => {
        latest.set(modelDir, progress);
        await Promise.all([...own].map((listener) => listener(progress)));
      },
    }).finally(() => {
      inflight.delete(modelDir);
      latest.delete(modelDir);
    });
    inflight.set(modelDir, pending);
  }
  try {
    await pending;
  } finally {
    if (options.onProgress) own.delete(options.onProgress);
  }
}

/** The model's download as it stands, or null when none is running. */
export function translatorDownloadProgress(model: TranslatorModelId, modelDir = translatorModelDir(model)): ModelDownloadProgress | null {
  return inflight.has(modelDir) ? latest.get(modelDir) ?? { downloadedBytes: 0, totalBytes: translatorDownloadBytes(model) } : null;
}
