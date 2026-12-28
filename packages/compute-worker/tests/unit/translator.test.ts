import { describe, expect, test, vi } from 'vitest';
import { TranslatorDownloadingError, translateText, type TranslatorDeps } from '../../src/inference/translation/translator';
import type { TranslationStep } from '../../src/inference/translation/text';

function fakeDeps(overrides: Partial<TranslatorDeps> = {}): TranslatorDeps & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    ensureModel: vi.fn(async () => undefined),
    downloadProgress: vi.fn(() => null),
    translatePiece: vi.fn(async ({ model }: TranslationStep, text: string) => {
      calls.push(`${model}:${text}`);
      return `[${model} ${text}]`;
    }),
    ...overrides,
  };
}

describe('built-in translator', () => {
  test('translates each sentence and pivots French to Arabic through English', async () => {
    const deps = fakeDeps();
    await expect(translateText({ text: 'Un. Deux.\nTrois.', translator: 'opus-mt', source: 'fr', target: 'ar' }, deps))
      .resolves.toBe('[en-ar [fr-en Un.]] [en-ar [fr-en Deux.]]\n[en-ar [fr-en Trois.]]');
    expect(deps.ensureModel).toHaveBeenCalledWith('fr-en');
    expect(deps.ensureModel).toHaveBeenCalledWith('en-ar');
    expect(deps.calls[0]).toBe('fr-en:Un.');
  });

  test('sends French to Arabic straight through NLLB-200, keeping each translator\'s answers apart', async () => {
    const deps = fakeDeps();
    const input = { text: 'Quatre. Cinq.', source: 'fr', target: 'ar' } as const;
    await expect(translateText({ ...input, translator: 'nllb-200' }, deps)).resolves.toBe('[nllb-200 Quatre.] [nllb-200 Cinq.]');
    expect(deps.ensureModel).toHaveBeenCalledTimes(1);
    expect(deps.translatePiece).toHaveBeenCalledWith({ model: 'nllb-200', source: 'fr', target: 'ar' }, 'Quatre.');
    await expect(translateText({ ...input, translator: 'opus-mt' }, deps)).resolves.toContain('en-ar');
  });

  test('reports a download still running after the wait, and leaves it running', async () => {
    let finish!: () => void;
    const download = new Promise<void>((resolve) => { finish = resolve; });
    const deps = fakeDeps({
      ensureModel: vi.fn(() => download),
      downloadProgress: vi.fn(() => ({ downloadedBytes: 10, totalBytes: 100 })),
    });
    const error = await translateText({ text: 'Hello world.', translator: 'opus-mt', source: 'en', target: 'ar', downloadWaitMs: 5 }, deps)
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(TranslatorDownloadingError);
    expect((error as TranslatorDownloadingError).progress).toEqual({ downloadedBytes: 10, totalBytes: 100 });
    expect(deps.translatePiece).not.toHaveBeenCalled();
    finish();
    await expect(translateText({ text: 'Hello world.', translator: 'opus-mt', source: 'en', target: 'ar', downloadWaitMs: 5 }, deps))
      .resolves.toBe('[en-ar Hello world.]');
  });

  test('stops between sentences once the request is gone, and refuses empty or long text', async () => {
    const controller = new AbortController();
    const deps = fakeDeps({
      translatePiece: vi.fn(async (_step: TranslationStep, text: string) => {
        controller.abort();
        return text;
      }),
    });
    await expect(translateText({ text: 'Stop one. Stop two.', translator: 'opus-mt', source: 'en', target: 'fr', signal: controller.signal }, deps))
      .rejects.toThrow();
    expect(deps.translatePiece).toHaveBeenCalledTimes(1);
    await expect(translateText({ text: '  ', translator: 'opus-mt', source: 'en', target: 'fr' }, fakeDeps())).rejects.toThrow(RangeError);
    await expect(translateText({ text: 'a'.repeat(2_001), translator: 'opus-mt', source: 'en', target: 'fr' }, fakeDeps())).rejects.toThrow(RangeError);
  });
});
