import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, open, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';

export type ModelComponentState = 'pending' | 'downloading' | 'verifying' | 'ready' | 'failed';

/** One named part of a multi-file model, such as a voice's weights or data. */
export type ModelComponentProgress = {
  name: string;
  totalBytes: number;
  downloadedBytes: number;
  state: ModelComponentState;
};

export type ModelDownloadProgress = {
  downloadedBytes: number;
  totalBytes: number;
  components?: ModelComponentProgress[];
};

export type ModelDownloadProgressHandler = (
  progress: ModelDownloadProgress,
) => void | Promise<void>;

export type ModelFetch = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>;

export async function downloadModelArtifact(input: {
  url: string;
  outPath: string;
  expectedBytes?: number;
  fetchImpl?: ModelFetch;
  onProgress?: ModelDownloadProgressHandler;
  /** Stops the transfer; the partial file is left for the caller to remove. */
  signal?: AbortSignal;
}): Promise<number> {
  const response = await (input.fetchImpl ?? fetch)(input.url, { signal: input.signal });
  if (!response.ok) {
    throw new Error(`Download failed for ${input.url}: ${response.status} ${response.statusText}`);
  }

  const responseBytes = Number(response.headers.get('content-length') ?? 0);
  const totalBytes = Math.max(0, Number(input.expectedBytes ?? 0)) || responseBytes;
  if (!response.body) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    await input.onProgress?.({ downloadedBytes: bytes.byteLength, totalBytes: totalBytes || bytes.byteLength });
    await writeFile(input.outPath, bytes);
    return bytes.byteLength;
  }

  // Written as it arrives: a model can be hundreds of megabytes, and holding
  // it in memory before writing would double the worker's peak.
  const reader = response.body.getReader();
  const file = await open(input.outPath, 'w');
  let downloadedBytes = 0;
  try {
    await input.onProgress?.({ downloadedBytes, totalBytes });
    for (;;) {
      input.signal?.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      if (!value?.byteLength) continue;
      await file.write(value);
      downloadedBytes += value.byteLength;
      await input.onProgress?.({ downloadedBytes, totalBytes: totalBytes || downloadedBytes });
    }
  } catch (error) {
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    await file.close();
  }
  return downloadedBytes;
}

/** A file of a model pinned to one revision, checked by size and SHA-256 before use. */
export interface PinnedModelFile {
  /** Relative to the model directory and to the revision's base URL. */
  path: string;
  size: number;
  sha256: string;
  /** The progress row this file counts toward. */
  component: string;
}

export async function sha256OfFile(filePath: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filePath)) hash.update(chunk as Buffer);
  return hash.digest('hex');
}

export async function pinnedFileMatches(filePath: string, file: Pick<PinnedModelFile, 'size' | 'sha256'>): Promise<boolean> {
  const info = await stat(filePath).catch(() => null);
  if (!info || info.size !== file.size) return false;
  return (await sha256OfFile(filePath)) === file.sha256;
}

/**
 * Makes every listed file present and verified under `modelDir`, downloading
 * the missing ones from `baseUrl` one at a time. Each file is written beside
 * its target and renamed into place only after it matches its pin. `verified`
 * remembers checked files for the life of the process, so a later call does
 * not hash hundreds of megabytes again.
 */
export async function ensurePinnedModelFiles(options: {
  label: string;
  baseUrl: string;
  modelDir: string;
  files: readonly PinnedModelFile[];
  verified: Set<string>;
  fetchImpl?: ModelFetch;
  onProgress?: ModelDownloadProgressHandler;
  signal?: AbortSignal;
}): Promise<void> {
  const { modelDir, files, verified } = options;
  const target = (file: PinnedModelFile) => path.join(modelDir, file.path);
  const key = (file: PinnedModelFile) => `${modelDir}:${file.path}`;
  const missing: PinnedModelFile[] = [];
  for (const file of files) {
    if (verified.has(key(file))) continue;
    if (await pinnedFileMatches(target(file), file)) verified.add(key(file));
    else missing.push(file);
  }
  if (missing.length === 0) return;

  const states: ModelComponentProgress[] = [...new Set(files.map((file) => file.component))].map((name) => {
    const all = files.filter((file) => file.component === name);
    const absent = missing.filter((file) => file.component === name);
    const totalBytes = all.reduce((sum, file) => sum + file.size, 0);
    return {
      name,
      totalBytes,
      downloadedBytes: totalBytes - absent.reduce((sum, file) => sum + file.size, 0),
      state: absent.length === 0 ? 'ready' : 'pending',
    };
  });
  const report = async () => options.onProgress?.({
    downloadedBytes: states.reduce((sum, state) => sum + state.downloadedBytes, 0),
    totalBytes: states.reduce((sum, state) => sum + state.totalBytes, 0),
    components: states.map((state) => ({ ...state })),
  });
  await report();

  for (const file of missing) {
    options.signal?.throwIfAborted();
    const state = states.find((entry) => entry.name === file.component)!;
    const out = target(file);
    const tmp = `${out}.tmp`;
    await mkdir(path.dirname(out), { recursive: true });
    state.state = 'downloading';
    const before = state.downloadedBytes;
    await downloadModelArtifact({
      url: `${options.baseUrl}/${file.path}`,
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
    if (!(await pinnedFileMatches(tmp, file))) {
      await unlink(tmp).catch(() => undefined);
      state.state = 'failed';
      await report();
      throw new Error(`${options.label} file failed verification: ${file.path}`);
    }
    await rename(tmp, out);
    verified.add(key(file));
    state.downloadedBytes = before + file.size;
    state.state = missing.some((later) => later.component === file.component && !verified.has(key(later)))
      ? 'downloading' : 'ready';
    await report();
  }
}
