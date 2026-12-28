import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, expect, test, vi } from 'vitest';
import { DOCSTORE_DIR } from '../../src/infrastructure/platform';

const { assets } = vi.hoisted(() => ({ assets: { dir: '' } }));
vi.mock('../../src/worker-paths', () => ({ resolveWorkerPath: () => assets.dir }));
vi.mock('fs/promises', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs/promises')>();
  return { ...actual, readFile: vi.fn(actual.readFile) };
});

const modelDir = path.join(DOCSTORE_DIR, 'model');
// Manifest name -> name on disk; a file's bytes are its manifest name.
const files = {
  'model.onnx': 'PP-DocLayoutV3.onnx',
  'model.onnx.data': 'PP-DocLayoutV3.onnx.data',
  'config.json': 'pp-doclayoutv3.config.json',
  'preprocessor_config.json': 'pp-doclayoutv3.preprocessor_config.json',
};
const download = vi.fn(async (url: string) => {
  const name = path.posix.basename(url).replace('PP-DocLayoutV3', 'model');
  return new Response(name);
});

assets.dir = mkdtempSync(path.join(tmpdir(), 'openreader-pdf-assets-'));
writeFileSync(path.join(assets.dir, 'LICENSE.txt'), 'LICENSE.txt');
writeFileSync(path.join(assets.dir, 'manifest.json'), JSON.stringify({
  files: [...Object.keys(files), 'LICENSE.txt'].map((name) => ({
    path: name, size: name.length, sha256: createHash('sha256').update(name).digest('hex'),
  })),
}));
afterAll(() => {
  rmSync(assets.dir, { recursive: true, force: true });
  vi.unstubAllGlobals();
});

const weightReads = () => vi.mocked(readFile).mock.calls
  .filter(([file]) => String(file).includes('PP-DocLayoutV3')).length;
let ensureModel: () => Promise<string>;

beforeEach(async () => {
  mkdirSync(modelDir, { recursive: true });
  for (const [name, file] of Object.entries(files)) writeFileSync(path.join(modelDir, file), name);
  vi.stubGlobal('fetch', download);
  download.mockClear();
  vi.resetModules();
  ({ ensureModel } = await import('../../src/inference/pdf/model'));
  vi.mocked(readFile).mockClear();
});

test('reads the model weights once, however many pages ask for the model', async () => {
  for (let page = 0; page < 5; page += 1) await ensureModel();
  expect(weightReads()).toBe(2);
  expect(download).not.toHaveBeenCalled();
});

test('replaces a damaged file, and downloads again when the files disappear later', async () => {
  writeFileSync(path.join(modelDir, files['model.onnx']), 'damaged!!!');
  await ensureModel();
  expect(download).toHaveBeenCalledTimes(4);

  rmSync(path.join(modelDir, files['model.onnx.data']));
  await ensureModel();
  expect(download).toHaveBeenCalledTimes(8);
  await ensureModel();
  expect(download).toHaveBeenCalledTimes(8);
});
