/**
 * Runs Supertonic 3 on the worker's ONNX thread. Eight denoising steps match
 * the published default. The model returns one duration for the chunk, so
 * word timing is left to Whisper.
 */

import { readFile } from 'node:fs/promises';
import type { SupertonicLanguage } from '@openreader/tts/language';
import { supertonicSpeakerForVoice, type SupertonicSpeaker } from '@openreader/tts/provider-catalog';
import { openOnnxThreadSession, type OnnxOutputs, type OnnxThreadSession } from '../onnx-thread';
import type { ModelDownloadProgressHandler } from '../model-download';
import { chunkSupertonicText, encodeSupertonicText } from './text';
import {
  ensureSupertonicAssets,
  SUPERTONIC_MODEL_DIR,
  SUPERTONIC_SAMPLE_RATE,
  supertonicAssetPath,
} from './model-files';

const TOTAL_STEPS = 8;
const MIN_SPEED = 0.7;
const MAX_SPEED = 2;
const DEFAULT_SPEED = 1.05;
const SILENCE_SECONDS = 0.3;

interface TtsConfig {
  ae: { sample_rate: number; base_chunk_size: number };
  ttl: { latent_dim: number; chunk_compress_factor: number };
}

interface VoiceStyle {
  ttl: Float32Array;
  ttlDims: number[];
  dp: Float32Array;
  dpDims: number[];
}

export interface SupertonicRuntime {
  sampleRate: number;
  baseChunkSize: number;
  chunkCompressFactor: number;
  latentDim: number;
  indexer: number[];
  /** Speaker styles, read the first time each one speaks. */
  voiceFor: (speaker: SupertonicSpeaker) => Promise<VoiceStyle>;
  duration: OnnxThreadSession;
  textEncoder: OnnxThreadSession;
  estimator: OnnxThreadSession;
  vocoder: OnnxThreadSession;
}

export interface SupertonicSynthesisRequest {
  text: string;
  language: SupertonicLanguage;
  voice: string;
  speed: number;
}

let runtime: Promise<SupertonicRuntime> | null = null;

function clampSpeed(speed: number): number {
  if (!Number.isFinite(speed) || speed <= 0) return DEFAULT_SPEED;
  return Math.min(MAX_SPEED, Math.max(MIN_SPEED, speed));
}

function flattenStyle(value: unknown, into: number[] = []): number[] {
  if (typeof value === 'number') into.push(value);
  else if (Array.isArray(value)) for (const item of value) flattenStyle(item, into);
  else throw new Error('Supertonic voice style is not numeric');
  return into;
}

async function loadVoice(modelDir: string, voice: SupertonicSpeaker): Promise<VoiceStyle> {
  const parsed = JSON.parse(await readFile(supertonicAssetPath(`voice_styles/${voice}.json`, modelDir), 'utf8')) as {
    style_ttl: { data: unknown; dims: number[] };
    style_dp: { data: unknown; dims: number[] };
  };
  const ttl = Float32Array.from(flattenStyle(parsed.style_ttl.data));
  const dp = Float32Array.from(flattenStyle(parsed.style_dp.data));
  const expect = (dims: number[]) => dims.reduce((product, dim) => product * dim, 1);
  if (ttl.length !== expect(parsed.style_ttl.dims) || dp.length !== expect(parsed.style_dp.dims)) {
    throw new Error(`Supertonic voice ${voice} does not match its dimensions`);
  }
  return { ttl, ttlDims: parsed.style_ttl.dims, dp, dpDims: parsed.style_dp.dims };
}

async function loadRuntime(modelDir: string): Promise<SupertonicRuntime> {
  const at = (relative: string) => supertonicAssetPath(relative, modelDir);
  const [configText, indexerText, duration, textEncoder, estimator, vocoder] = await Promise.all([
    readFile(at('onnx/tts.json'), 'utf8'),
    readFile(at('onnx/unicode_indexer.json'), 'utf8'),
    openOnnxThreadSession(at('onnx/duration_predictor.onnx')),
    openOnnxThreadSession(at('onnx/text_encoder.onnx')),
    openOnnxThreadSession(at('onnx/vector_estimator.onnx')),
    openOnnxThreadSession(at('onnx/vocoder.onnx')),
  ]);
  const config = JSON.parse(configText) as TtsConfig;
  const voices = new Map<SupertonicSpeaker, Promise<VoiceStyle>>();
  return {
    sampleRate: config.ae.sample_rate,
    baseChunkSize: config.ae.base_chunk_size,
    chunkCompressFactor: config.ttl.chunk_compress_factor,
    latentDim: config.ttl.latent_dim,
    indexer: JSON.parse(indexerText) as number[],
    voiceFor: (speaker) => {
      let style = voices.get(speaker);
      if (!style) {
        style = loadVoice(modelDir, speaker);
        voices.set(speaker, style);
        style.catch(() => voices.delete(speaker));
      }
      return style;
    },
    duration,
    textEncoder,
    estimator,
    vocoder,
  };
}

async function getRuntime(
  speaker: SupertonicSpeaker,
  onProgress?: ModelDownloadProgressHandler,
  signal?: AbortSignal,
  modelDir?: string,
): Promise<SupertonicRuntime> {
  await ensureSupertonicAssets({ speaker, ...(modelDir ? { modelDir } : {}), ...(onProgress ? { onProgress } : {}), ...(signal ? { signal } : {}) });
  if (runtime && !modelDir) return runtime;
  const pending = loadRuntime(modelDir ?? SUPERTONIC_MODEL_DIR);
  if (!modelDir) {
    runtime = pending.catch((error: unknown) => {
      runtime = null;
      throw error;
    });
    return runtime;
  }
  return pending;
}

function onlyFloat(outputs: OnnxOutputs, label: string): { data: Float32Array; dims: readonly number[] } {
  const names = Object.keys(outputs).filter((name) => name !== 'dims' && outputs[name] instanceof Float32Array);
  if (names.length !== 1) throw new Error(`Supertonic ${label} returned ${names.join(', ') || 'nothing'}`);
  const name = names[0]!;
  return { data: outputs[name] as Float32Array, dims: outputs.dims?.[name] ?? [(outputs[name] as Float32Array).length] };
}

function gaussian(length: number): Float32Array {
  const out = new Float32Array(length);
  for (let index = 0; index < length; index += 2) {
    const u1 = Math.max(Number.EPSILON, Math.random());
    const u2 = Math.random();
    const magnitude = Math.sqrt(-2 * Math.log(u1));
    const angle = 2 * Math.PI * u2;
    out[index] = magnitude * Math.cos(angle);
    if (index + 1 < length) out[index + 1] = magnitude * Math.sin(angle);
  }
  return out;
}

function copyFloat(data: Float32Array): Float32Array {
  return new Float32Array(data);
}

/** Seconds of speech become the latent width the denoiser expects. */
export function supertonicLatentPlan(durationSeconds: number, sampleRate: number, baseChunkSize: number, chunkCompressFactor: number): {
  wavLength: number;
  latentLength: number;
} {
  const chunk = baseChunkSize * chunkCompressFactor;
  const wavLength = Math.max(0, Math.trunc(durationSeconds * sampleRate));
  const wavLengthFloat = Math.max(0, durationSeconds * sampleRate);
  const latentLength = Math.trunc((wavLengthFloat + chunk - 1) / chunk);
  return { wavLength, latentLength: Math.max(1, latentLength) };
}

async function synthesizeChunk(
  runtime: SupertonicRuntime,
  text: string,
  language: SupertonicLanguage,
  voice: VoiceStyle,
  speed: number,
  signal?: AbortSignal,
): Promise<Float32Array> {
  signal?.throwIfAborted();
  // Each run takes ownership of its feed buffers, so every call gets a copy.
  const { ids, mask } = encodeSupertonicText(text, language, runtime.indexer);
  const textDims = [1, ids.length];
  const maskDims = [1, 1, mask.length];
  const durationOut = onlyFloat(await runtime.duration.run({
    text_ids: { type: 'int64', data: new BigInt64Array(ids), dims: textDims },
    style_dp: { type: 'float32', data: copyFloat(voice.dp), dims: voice.dpDims },
    text_mask: { type: 'float32', data: new Float32Array(mask), dims: maskDims },
  }), 'duration');
  const predicted = durationOut.data[0];
  if (predicted === undefined || !Number.isFinite(predicted) || predicted <= 0) {
    throw new Error('Supertonic returned no duration');
  }
  const duration = Math.min(120, Math.max(0.05, predicted / speed));
  const plan = supertonicLatentPlan(duration, runtime.sampleRate, runtime.baseChunkSize, runtime.chunkCompressFactor);
  const textEmb = onlyFloat(await runtime.textEncoder.run({
    text_ids: { type: 'int64', data: new BigInt64Array(ids), dims: textDims },
    style_ttl: { type: 'float32', data: copyFloat(voice.ttl), dims: voice.ttlDims },
    text_mask: { type: 'float32', data: new Float32Array(mask), dims: maskDims },
  }), 'text embedding');

  const channels = runtime.latentDim * runtime.chunkCompressFactor;
  const latent = gaussian(channels * plan.latentLength);
  const latentMask = new Float32Array(plan.latentLength).fill(1);
  const valid = Math.min(plan.latentLength, Math.max(1, Math.floor((plan.wavLength + runtime.baseChunkSize * runtime.chunkCompressFactor - 1) / (runtime.baseChunkSize * runtime.chunkCompressFactor))));
  for (let index = valid; index < latentMask.length; index += 1) latentMask[index] = 0;
  for (let channel = 0; channel < channels; channel += 1) {
    const offset = channel * plan.latentLength;
    for (let time = 0; time < plan.latentLength; time += 1) latent[offset + time]! *= latentMask[time]!;
  }

  let noisy = latent;
  for (let step = 0; step < TOTAL_STEPS; step += 1) {
    signal?.throwIfAborted();
    const latentLength = noisy.length;
    const estimated = onlyFloat(await runtime.estimator.run({
      noisy_latent: { type: 'float32', data: noisy, dims: [1, channels, plan.latentLength] },
      text_emb: { type: 'float32', data: copyFloat(textEmb.data), dims: textEmb.dims },
      style_ttl: { type: 'float32', data: copyFloat(voice.ttl), dims: voice.ttlDims },
      text_mask: { type: 'float32', data: new Float32Array(mask), dims: maskDims },
      latent_mask: { type: 'float32', data: new Float32Array(latentMask), dims: [1, 1, plan.latentLength] },
      current_step: { type: 'float32', data: new Float32Array([step]), dims: [1] },
      total_step: { type: 'float32', data: new Float32Array([TOTAL_STEPS]), dims: [1] },
    }), 'latent');
    if (estimated.data.length !== latentLength) {
      throw new Error(`Supertonic latent changed length from ${latentLength} to ${estimated.data.length}`);
    }
    noisy = estimated.data;
  }
  const wave = onlyFloat(await runtime.vocoder.run({
    latent: { type: 'float32', data: noisy, dims: [1, channels, plan.latentLength] },
  }), 'waveform');
  const heard = Math.min(wave.data.length, Math.max(1, Math.trunc(runtime.sampleRate * duration)));
  return wave.data.subarray(0, heard);
}

export function encodeSupertonicWav(samples: Float32Array, sampleRate = SUPERTONIC_SAMPLE_RATE): Buffer {
  const wav = Buffer.alloc(44 + samples.length * 2);
  wav.write('RIFF', 0, 'ascii');
  wav.writeUInt32LE(36 + samples.length * 2, 4);
  wav.write('WAVE', 8, 'ascii');
  wav.write('fmt ', 12, 'ascii');
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36, 'ascii');
  wav.writeUInt32LE(samples.length * 2, 40);
  for (let index = 0; index < samples.length; index += 1) {
    const sample = Math.max(-1, Math.min(1, samples[index]!));
    wav.writeInt16LE(Math.round(sample < 0 ? sample * 0x8000 : sample * 0x7fff), 44 + index * 2);
  }
  return wav;
}

/** 44.1 kHz mono WAV for one passage. */
export async function synthesizeSupertonic(
  request: SupertonicSynthesisRequest,
  signal?: AbortSignal,
  onProgress?: ModelDownloadProgressHandler,
  modelDir?: string,
): Promise<Buffer> {
  const speaker = supertonicSpeakerForVoice(request.voice);
  const loaded = await getRuntime(speaker, onProgress, signal, modelDir);
  const voice = await loaded.voiceFor(speaker);
  const speed = clampSpeed(request.speed);
  const chunks = chunkSupertonicText(request.text);
  const pieces: Float32Array[] = [];
  let total = 0;
  const silenceLength = Math.round(loaded.sampleRate * SILENCE_SECONDS);
  for (const [index, chunk] of chunks.entries()) {
    const samples = await synthesizeChunk(loaded, chunk, request.language, voice, speed, signal);
    if (index > 0) {
      pieces.push(new Float32Array(silenceLength));
      total += silenceLength;
    }
    pieces.push(samples);
    total += samples.length;
  }
  const joined = new Float32Array(total || Math.round(loaded.sampleRate / 10));
  let offset = 0;
  for (const piece of pieces) {
    joined.set(piece, offset);
    offset += piece.length;
  }
  return encodeSupertonicWav(joined, loaded.sampleRate);
}

export async function prepareSupertonic(
  onProgress?: ModelDownloadProgressHandler,
  voice?: string,
  signal?: AbortSignal,
): Promise<void> {
  await getRuntime(supertonicSpeakerForVoice(voice), onProgress, signal);
}
