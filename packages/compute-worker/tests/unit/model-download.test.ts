import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';

import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';

import { downloadModelArtifact, ensurePinnedModelFiles } from '../../src/inference/model-download';

const cleanupDirs: string[] = [];

afterEach(async () => {
  await Promise.all(cleanupDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('model artifact downloads', () => {
  test('streams byte progress while preserving the downloaded artifact', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'openreader-model-download-'));
    cleanupDirs.push(dir);
    const outPath = join(dir, 'model.bin');
    const progress: Array<{ downloadedBytes: number; totalBytes: number }> = [];
    const fetchImpl = vi.fn(async () => new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(Uint8Array.from([1, 2]));
        controller.enqueue(Uint8Array.from([3, 4, 5]));
        controller.close();
      },
    }), {
      status: 200,
      headers: { 'content-length': '5' },
    }));

    await expect(downloadModelArtifact({
      url: 'https://models.example/model.bin',
      outPath,
      expectedBytes: 5,
      fetchImpl,
      onProgress: (snapshot) => { progress.push(snapshot); },
    })).resolves.toBe(5);

    expect([...await readFile(outPath)]).toEqual([1, 2, 3, 4, 5]);
    expect(progress).toEqual([
      { downloadedBytes: 0, totalBytes: 5 },
      { downloadedBytes: 2, totalBytes: 5 },
      { downloadedBytes: 5, totalBytes: 5 },
    ]);
  });
});

describe('pinned model files', () => {
  test('downloads a missing file once, then trusts it, and refuses one that does not match', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'openreader-pinned-'));
    cleanupDirs.push(dir);
    const bytes = Uint8Array.from([7, 8, 9]);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    const fetchImpl = vi.fn(async () => new Response(bytes, { status: 200 }));
    const verified = new Set<string>();
    const files = [{ path: 'onnx/a.bin', size: 3, sha256, component: 'Weights' }];
    const options = { label: 'Test', baseUrl: 'https://models.example/rev', modelDir: dir, files, verified, fetchImpl };

    await ensurePinnedModelFiles(options);
    await ensurePinnedModelFiles(options);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl).toHaveBeenCalledWith('https://models.example/rev/onnx/a.bin', expect.anything());
    expect([...await readFile(join(dir, 'onnx', 'a.bin'))]).toEqual([7, 8, 9]);

    await expect(ensurePinnedModelFiles({ ...options, verified: new Set(), files: [{ ...files[0]!, path: 'b.bin', sha256: '0'.repeat(64) }] }))
      .rejects.toThrow('Test file failed verification: b.bin');
    expect(existsSync(join(dir, 'b.bin'))).toBe(false);
    expect(existsSync(join(dir, 'b.bin.tmp'))).toBe(false);
  });
});
