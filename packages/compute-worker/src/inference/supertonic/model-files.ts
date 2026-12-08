/**
 * Supertonic 3 (Supertone, OpenRAIL-M), pinned. Local Kokoro cannot phonemize
 * French and has no Arabic voice, so those languages download this model on
 * first use into `DOCSTORE_DIR/model/supertonic-3`. Nothing here is committed.
 */

import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, rename, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { DOCSTORE_DIR } from '../../infrastructure/platform';
import {
  downloadModelArtifact,
  type ModelComponentProgress,
  type ModelComponentState,
  type ModelDownloadProgressHandler,
  type ModelFetch,
} from '../model-download';

const SUPERTONIC_REVISION = '3cadd1ee6394adea1bd021217a0e650ede09a323';
const SUPERTONIC_BASE_URL =
  `https://huggingface.co/Supertone/supertonic-3/resolve/${SUPERTONIC_REVISION}`;

export const SUPERTONIC_MODEL_DIR = path.join(DOCSTORE_DIR, 'model', 'supertonic-3');
export const SUPERTONIC_SAMPLE_RATE = 44_100;
export const SUPERTONIC_VOICES = ['F1', 'M1'] as const;
export type SupertonicVoice = (typeof SUPERTONIC_VOICES)[number];

interface SupertonicFile {
  path: string;
  size: number;
  sha256: string;
  component: 'Supertonic weights' | 'Supertonic voices';
}

const FILES: readonly SupertonicFile[] = [
  { component: 'Supertonic weights', path: 'onnx/duration_predictor.onnx', size: 3_700_147, sha256: 'c3eb91414d5ff8a7a239b7fe9e34e7e2bf8a8140d8375ffb14718b1c639325db' },
  { component: 'Supertonic weights', path: 'onnx/text_encoder.onnx', size: 36_416_150, sha256: 'c7befd5ea8c3119769e8a6c1486c4edc6a3bc8365c67621c881bbb774b9902ff' },
  { component: 'Supertonic weights', path: 'onnx/vector_estimator.onnx', size: 256_534_781, sha256: '883ac868ea0275ef0e991524dc64f16b3c0376efd7c320af6b53f5b780d7c61c' },
  { component: 'Supertonic weights', path: 'onnx/vocoder.onnx', size: 101_424_195, sha256: '085de76dd8e8d5836d6ca66826601f615939218f90e519f70ee8a36ed2a4c4ba' },
  { component: 'Supertonic weights', path: 'onnx/tts.json', size: 8_253, sha256: '42078d3aef1cd43ab43021f3c54f47d2d75ceb4e75f627f118890128b06a0d09' },
  { component: 'Supertonic weights', path: 'onnx/unicode_indexer.json', size: 277_676, sha256: '9bf7346e43883a81f8645c81224f786d43c5b57f3641f6e7671a7d6c493cb24f' },
  { component: 'Supertonic voices', path: 'voice_styles/F1.json', size: 292_046, sha256: 'bbdec6ee00231c2c742ad05483df5334cab3b52fda3ba38e6a07059c4563dbc2' },
  { component: 'Supertonic voices', path: 'voice_styles/M1.json', size: 291_748, sha256: 'e35604687f5d23694b8e91593a93eec0e4eca6c0b02bb8ed69139ab2ea6b0a5b' },
];

export function supertonicAssetPath(relativePath: string, modelDir = SUPERTONIC_MODEL_DIR): string {
  return path.join(modelDir, relativePath);
}

/** Kokoro's second letter is the gender: `am_adam` is male, `af_heart` is female. */
export function supertonicVoiceForKokoro(voice: string | null | undefined): SupertonicVoice {
  const first = voice?.split('+')[0]?.trim().replace(/\([^)]*\)/gu, '') ?? '';
  return first[1]?.toLowerCase() === 'm' ? 'M1' : 'F1';
}

function filesForVoice(_voice: SupertonicVoice): readonly SupertonicFile[] {
  // Both speakers are small next to the weights, and a book can switch gender
  // without a second download.
  return FILES;
}

async function sha256OfFile(filePath: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filePath)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

async function fileMatches(filePath: string, file: SupertonicFile): Promise<boolean> {
  const info = await stat(filePath).catch(() => null);
  if (!info || info.size !== file.size) return false;
  return (await sha256OfFile(filePath)) === file.sha256;
}

const verified = new Set<string>();
let downloadTail: Promise<void> = Promise.resolve();

export async function ensureSupertonicAssets(options: {
  voice: SupertonicVoice;
  modelDir?: string;
  fetchImpl?: ModelFetch;
  onProgress?: ModelDownloadProgressHandler;
  signal?: AbortSignal;
} ): Promise<void> {
  options.signal?.throwIfAborted();
  const run = downloadTail.then(() => downloadSupertonicAssets(options));
  downloadTail = run.catch(() => undefined);
  await run;
}

async function downloadSupertonicAssets(options: {
  voice: SupertonicVoice;
  modelDir?: string;
  fetchImpl?: ModelFetch;
  onProgress?: ModelDownloadProgressHandler;
  signal?: AbortSignal;
}): Promise<void> {
  const modelDir = options.modelDir ?? SUPERTONIC_MODEL_DIR;
  const wanted = filesForVoice(options.voice);
  const missing: SupertonicFile[] = [];
  for (const file of wanted) {
    const key = `${modelDir}:${file.path}`;
    if (verified.has(key)) continue;
    if (await fileMatches(supertonicAssetPath(file.path, modelDir), file)) verified.add(key);
    else missing.push(file);
  }
  if (missing.length === 0) return;

  const components = ['Supertonic weights', 'Supertonic voices'] as const;
  const states: ModelComponentProgress[] = components.map((name) => {
    const files = wanted.filter((file) => file.component === name);
    const absent = missing.filter((file) => file.component === name);
    const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
    const state: ModelComponentState = absent.length === 0 ? 'ready' : 'pending';
    return {
      name,
      totalBytes,
      downloadedBytes: totalBytes - absent.reduce((sum, file) => sum + file.size, 0),
      state,
    };
  }).filter((state) => state.totalBytes > 0);
  const report = async () => options.onProgress?.({
    downloadedBytes: states.reduce((sum, state) => sum + state.downloadedBytes, 0),
    totalBytes: states.reduce((sum, state) => sum + state.totalBytes, 0),
    components: states.map((state) => ({ ...state })),
  });
  await report();

  for (const file of missing) {
    options.signal?.throwIfAborted();
    const state = states.find((entry) => entry.name === file.component)!;
    const target = supertonicAssetPath(file.path, modelDir);
    const tmp = `${target}.tmp`;
    await mkdir(path.dirname(target), { recursive: true });
    state.state = 'downloading';
    const before = state.downloadedBytes;
    await downloadModelArtifact({
      url: `${SUPERTONIC_BASE_URL}/${file.path}`,
      outPath: tmp,
      expectedBytes: file.size,
      fetchImpl: options.fetchImpl,
      signal: options.signal,
      onProgress: async ({ downloadedBytes }) => {
        state.downloadedBytes = before + Math.min(file.size, downloadedBytes);
        await report();
      },
    }).catch(async (error: unknown) => {
      await unlink(tmp).catch(() => undefined);
      state.state = 'failed';
      await report();
      throw error;
    });
    state.state = 'verifying';
    await report();
    if (!(await fileMatches(tmp, file))) {
      await unlink(tmp).catch(() => undefined);
      state.state = 'failed';
      await report();
      throw new Error(`Supertonic file failed verification: ${file.path}`);
    }
    await rename(tmp, target);
    verified.add(`${modelDir}:${file.path}`);
    state.downloadedBytes = before + file.size;
    state.state = missing.some((later) => later.component === file.component && later.path !== file.path
      && !verified.has(`${modelDir}:${later.path}`)) ? 'downloading' : 'ready';
    await report();
  }
}
