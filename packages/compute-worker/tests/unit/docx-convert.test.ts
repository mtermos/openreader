import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, expect, test, vi } from 'vitest';
import { DOCSTORE_DIR } from '../../src/infrastructure/platform';

const keptProfile = path.join(DOCSTORE_DIR, 'libreoffice-profile');
type Run = { profile: string; succeed: () => void; fail: (error?: Error) => void };
const runs: Run[] = [];

// Stands in for LibreOffice: each run ends when the test says so.
vi.mock('node:child_process', () => ({
  spawn: (_command: string, args: string[]) => {
    const child = Object.assign(new EventEmitter(), { kill: vi.fn() });
    const profile = fileURLToPath(args[0].slice(args[0].indexOf('=') + 1));
    mkdirSync(profile, { recursive: true });
    runs.push({
      profile,
      succeed: () => {
        writeFileSync(path.join(args[args.indexOf('--outdir') + 1], 'input.pdf'), '%PDF-');
        child.emit('close', 0);
      },
      fail: (error) => (error ? child.emit('error', error) : child.emit('close', 1)),
    });
    return child;
  },
}));

let convert: (bytes: Buffer) => Promise<Buffer>;
const start = async () => {
  const count = runs.length;
  const result = convert(Buffer.from('docx'));
  result.catch(() => undefined);
  await vi.waitFor(() => expect(runs).toHaveLength(count + 1));
  return { result, run: runs[count] };
};

beforeEach(async () => {
  runs.length = 0;
  vi.resetModules();
  convert = (await import('../../src/inference/docx/convert')).convertDocxBufferToPdfBuffer;
});

test('conversions reuse one profile, but never two at the same time', async () => {
  const first = await start();
  const overlapping = await start();
  expect(first.run.profile).toBe(keptProfile);
  expect(overlapping.run.profile).not.toBe(keptProfile);
  overlapping.run.succeed();
  first.run.succeed();
  expect((await first.result).toString()).toBe('%PDF-');
  await overlapping.result;
  expect(existsSync(keptProfile)).toBe(true);
  expect(existsSync(overlapping.run.profile)).toBe(false);

  const next = await start();
  expect(next.run.profile).toBe(keptProfile);
  next.run.succeed();
  await next.result;
});

test('a failed conversion drops the kept profile, and the retry uses a new one', async () => {
  const failed = await start();
  failed.run.fail();
  await expect(failed.result).rejects.toThrow('LibreOffice DOCX conversion failed with code 1');
  expect(existsSync(keptProfile)).toBe(false);

  const retry = await start();
  expect(retry.run.profile).not.toBe(keptProfile);
  retry.run.succeed();
  await expect(retry.result).resolves.toBeTruthy();
});

test('says LibreOffice is missing when soffice is not on PATH', async () => {
  const missing = await start();
  missing.run.fail(Object.assign(new Error('spawn soffice ENOENT'), { code: 'ENOENT' }));
  await expect(missing.result).rejects.toThrow(
    'DOCX conversion needs LibreOffice, which is not installed where OpenReader can find it.',
  );
});
