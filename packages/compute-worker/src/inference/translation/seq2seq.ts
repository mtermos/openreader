/**
 * Beam search over an encoder and a merged decoder with ONNX Runtime, for the
 * Opus-MT (MarianMT) and NLLB-200 (M2M100) models. Runs on the translation thread
 * (translation-thread-worker.mjs), one sentence piece per call, so the worker's
 * event loop and playback never wait on it.
 */

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import * as ort from 'onnxruntime-node';
import { Tokenizer } from '@huggingface/tokenizers';
import { getOnnxThreadsPerJob } from '../../infrastructure/config';
import { createBeamSearch } from './beam-search';
import {
  finishTranslatedPiece,
  maxNewTokens,
  normalizeSourcePiece,
  languageTokens,
  MODEL_MAX_TOKENS,
  outputTokenIds,
  type TranslationStep,
  type TranslatorModelId,
} from './text';

interface ModelRuntime {
  encoder: ort.InferenceSession;
  decoder: ort.InferenceSession;
  tokenizer: Tokenizer;
  decoderStart: number;
  eos: number;
  pad: number;
  unk: number | null;
  layers: number;
  heads: number;
  headDim: number;
  suppress: number[];
}

export interface TranslationPieceRequest extends TranslationStep {
  modelDir: string;
  text: string;
}

/** The beam count in the Opus-MT models' own generation config. */
const BEAMS = 4;
/** Two models stay loaded: enough for a pivot through English without reloading. */
const LOADED_MAX = 2;
/** NLLB-200 holds about a gigabyte, so models nobody is using are let go. */
const IDLE_RELEASE_MS = 10 * 60_000;
const runtimes = new Map<string, Promise<ModelRuntime>>();
let idleRelease: ReturnType<typeof setTimeout> | undefined;

async function loadRuntime(model: TranslatorModelId, modelDir: string): Promise<ModelRuntime> {
  const read = (file: string) => readFile(path.join(modelDir, file), 'utf8');
  const [configText, generationText, tokenizerText, tokenizerConfigText] = await Promise.all([
    read('config.json'), read('generation_config.json'), read('tokenizer.json'), read('tokenizer_config.json'),
  ]);
  const config = JSON.parse(configText) as Record<string, unknown>;
  const generation = JSON.parse(generationText) as Record<string, unknown>;
  const tokenizer = new Tokenizer(JSON.parse(tokenizerText), JSON.parse(tokenizerConfigText));
  const number = (value: unknown, label: string) => {
    if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) throw new Error(`Translation model ${model} has no ${label}`);
    return value;
  };
  const pad = number(generation.pad_token_id ?? config.pad_token_id, 'pad token');
  const decoderStart = number(generation.decoder_start_token_id ?? config.decoder_start_token_id ?? pad, 'start token');
  const eos = number(generation.eos_token_id ?? config.eos_token_id, 'end token');
  const layers = number(config.decoder_layers, 'decoder layer count');
  const heads = number(config.decoder_attention_heads, 'attention head count');
  const dModel = number(config.d_model, 'model width');
  if (dModel % heads !== 0) throw new Error(`Translation model ${model} has an uneven head width`);
  const unk = tokenizer.token_to_id('<unk>') ?? null;
  const badWords = Array.isArray(generation.bad_words_ids) ? generation.bad_words_ids.flat() : [pad];

  const options: ort.InferenceSession.SessionOptions = {
    executionProviders: ['cpu'],
    graphOptimizationLevel: 'all',
    intraOpNumThreads: getOnnxThreadsPerJob(),
    interOpNumThreads: 1,
    executionMode: 'sequential',
  };
  const encoder = await ort.InferenceSession.create(path.join(modelDir, 'onnx', 'encoder_model_quantized.onnx'), options);
  const decoder = await ort.InferenceSession.create(path.join(modelDir, 'onnx', 'decoder_model_merged_quantized.onnx'), options)
    .catch(async (error: unknown) => {
      await encoder.release();
      throw error;
    });
  return {
    encoder,
    decoder,
    tokenizer,
    decoderStart,
    eos,
    pad,
    unk,
    layers,
    heads,
    headDim: dModel / heads,
    suppress: [...new Set([pad, ...(unk === null ? [] : [unk]), ...badWords.filter((id): id is number => typeof id === 'number')])],
  };
}

async function runtimeFor(model: TranslatorModelId, modelDir: string): Promise<ModelRuntime> {
  const existing = runtimes.get(modelDir);
  if (existing) {
    // Most recently used last.
    runtimes.delete(modelDir);
    runtimes.set(modelDir, existing);
    return existing;
  }
  while (runtimes.size >= LOADED_MAX) {
    const [oldestDir, oldest] = runtimes.entries().next().value!;
    runtimes.delete(oldestDir);
    const loaded = await oldest.catch(() => null);
    if (loaded) await Promise.all([loaded.encoder.release(), loaded.decoder.release()]);
  }
  const pending = loadRuntime(model, modelDir);
  runtimes.set(modelDir, pending);
  pending.catch(() => {
    if (runtimes.get(modelDir) === pending) runtimes.delete(modelDir);
  });
  return pending;
}

const int64 = (values: readonly number[], rows: number) =>
  new ort.Tensor('int64', BigInt64Array.from(values, BigInt), [rows, values.length / rows]);
const ones = (rows: number, columns: number) =>
  new ort.Tensor('int64', new BigInt64Array(rows * columns).fill(BigInt(1)), [rows, columns]);

/** The given rows of a batch-first tensor, in that order; a row can repeat. */
function takeRows(tensor: ort.Tensor, rows: readonly number[]): ort.Tensor {
  const data = tensor.data as Float32Array;
  const size = data.length / tensor.dims[0]!;
  const out = new Float32Array(size * rows.length);
  rows.forEach((row, index) => out.set(data.subarray(row * size, (row + 1) * size), index * size));
  return new ort.Tensor('float32', out, [rows.length, ...tensor.dims.slice(1)]);
}

/**
 * Keeps the BEAMS most likely translations at each token rather than only the
 * most likely next word. The beams run as one batch. `first`, when given, is
 * the token every answer starts with.
 */
async function beamSearch(runtime: ModelRuntime, hidden: ort.Tensor, inputTokens: number, first: number | null): Promise<number[]> {
  const limit = maxNewTokens(inputTokens);
  const search = createBeamSearch({ beams: BEAMS, eos: runtime.eos, limit });
  const empty = new ort.Tensor('float32', new Float32Array(0), [1, runtime.heads, 0, runtime.headDim]);
  let past: Record<string, ort.Tensor> = {};
  for (let layer = 0; layer < runtime.layers; layer += 1) {
    for (const part of ['decoder.key', 'decoder.value', 'encoder.key', 'encoder.value']) {
      past[`past_key_values.${layer}.${part}`] = empty;
    }
  }
  let states = hidden;
  let next = [runtime.decoderStart];
  for (let step = 0; step < limit; step += 1) {
    const outputs = await runtime.decoder.run({
      input_ids: int64(next, next.length),
      encoder_attention_mask: ones(next.length, inputTokens),
      encoder_hidden_states: states,
      use_cache_branch: new ort.Tensor('bool', Uint8Array.from([step === 0 ? 0 : 1]), [1]),
      ...past,
    });
    const logits = outputs.logits!.data as Float32Array;
    const vocab = outputs.logits!.dims[2]!;
    const rows = next.map((_, row) => {
      const scores = logits.subarray(row * vocab, (row + 1) * vocab);
      if (step === 0 && first !== null) {
        scores.fill(Number.NEGATIVE_INFINITY);
        scores[first] = 0;
        return scores;
      }
      for (const id of runtime.suppress) if (id < vocab) scores[id] = Number.NEGATIVE_INFINITY;
      return scores;
    });
    const kept = search.advance(rows);
    if (!kept) break;
    const parents = kept.map((beam) => beam.parent);
    const nextPast: Record<string, ort.Tensor> = {};
    for (let layer = 0; layer < runtime.layers; layer += 1) {
      for (const part of ['decoder.key', 'decoder.value']) {
        nextPast[`past_key_values.${layer}.${part}`] = takeRows(outputs[`present.${layer}.${part}`]!, parents);
      }
      for (const part of ['encoder.key', 'encoder.value']) {
        const name = `past_key_values.${layer}.${part}`;
        // The cross-attention cache is computed once, on the first step, and
        // is the same for every beam.
        const cache = step === 0 ? outputs[`present.${layer}.${part}`]! : past[name]!;
        nextPast[name] = cache.dims[0] === kept.length ? cache : takeRows(cache, kept.map(() => 0));
      }
    }
    if (states.dims[0] !== kept.length) states = takeRows(hidden, kept.map(() => 0));
    past = nextPast;
    next = kept.map((beam) => beam.token);
  }
  return search.best();
}

/** Translates one sentence piece. The model files must already be downloaded. */
export async function translatePiece(request: TranslationPieceRequest): Promise<string> {
  clearTimeout(idleRelease);
  try {
    return await runPiece(request);
  } finally {
    clearTimeout(idleRelease);
    idleRelease = setTimeout(() => void releaseTranslationModels(), IDLE_RELEASE_MS);
    idleRelease.unref();
  }
}

async function runPiece(request: TranslationPieceRequest): Promise<string> {
  const runtime = await runtimeFor(request.model, request.modelDir);
  const names = languageTokens(request);
  const tokenId = (token: string | null) => {
    if (token === null) return null;
    const id = runtime.tokenizer.token_to_id(token);
    if (id === undefined) throw new Error(`Translation model ${request.model} has no ${token} token`);
    return id;
  };
  const prefix = tokenId(names.source);
  const words = runtime.tokenizer.encode(normalizeSourcePiece(request.text), { add_special_tokens: false }).ids;
  if (words.length === 0) return '';
  const room = MODEL_MAX_TOKENS - (prefix === null ? 1 : 2);
  const ids = [...(prefix === null ? [] : [prefix]), ...words.slice(0, room), runtime.eos];

  const { last_hidden_state: hidden } = await runtime.encoder.run({
    input_ids: int64(ids, 1),
    attention_mask: ones(1, ids.length),
  });
  if (!hidden) throw new Error(`Translation model ${request.model} encoder returned nothing`);

  const generated = await beamSearch(runtime, hidden, ids.length, tokenId(names.target));
  const kept = outputTokenIds(generated, { eos: runtime.eos, pad: runtime.pad, unk: runtime.unk });
  return finishTranslatedPiece(request.text, runtime.tokenizer.decode(kept, { skip_special_tokens: true }), request.target);
}

/** Frees every loaded model; the next piece loads its model again. */
export async function releaseTranslationModels(): Promise<void> {
  const loaded = [...runtimes.values()];
  runtimes.clear();
  for (const pending of loaded) {
    const runtime = await pending.catch(() => null);
    if (runtime) await Promise.all([runtime.encoder.release(), runtime.decoder.release()]);
  }
}
