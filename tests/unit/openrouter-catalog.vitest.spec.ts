import { afterEach, beforeEach, expect, test, vi } from 'vitest';

const catalog = (id: string) => Response.json({
  data: [{ id, name: id, architecture: { output_modalities: ['speech'] }, supported_voices: ['Sarah'] }],
});
type Upstream = { answer: (response: Response) => void; fail: (error: Error) => void };

let upstream: Upstream[];
let fetchOpenRouterModels: typeof import('@openreader/tts/openrouter').fetchOpenRouterModels;

beforeEach(async () => {
  upstream = [];
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((answer, fail) => { upstream.push({ answer, fail }); })));
  // The catalog lives in the module, so each test starts with an empty one.
  vi.resetModules();
  ({ fetchOpenRouterModels } = await import('@openreader/tts/openrouter'));
});
afterEach(() => vi.unstubAllGlobals());

test('the model list and the voice list, asked for together, share one catalog download', async () => {
  const both = Promise.all([fetchOpenRouterModels(new AbortController().signal), fetchOpenRouterModels()]);
  expect(upstream).toHaveLength(1);
  upstream[0].answer(catalog('one'));
  const [models, voices] = await both;
  expect(models.map(({ id }) => id)).toEqual(['one']);
  expect(voices).toBe(models);
  expect(await fetchOpenRouterModels()).toBe(models);
  expect(upstream).toHaveLength(1);
});

test('a page that leaves stops waiting without cancelling the download for the others', async () => {
  const page = new AbortController();
  const left = fetchOpenRouterModels(page.signal);
  const stayed = fetchOpenRouterModels();
  page.abort(new Error('page closed'));
  await expect(left).rejects.toThrow('page closed');
  upstream[0].answer(catalog('one'));
  expect((await stayed).map(({ id }) => id)).toEqual(['one']);
  expect(upstream).toHaveLength(1);
});

test('a failed download reaches everyone waiting, and the next request tries again', async () => {
  const waiting = [fetchOpenRouterModels(), fetchOpenRouterModels(new AbortController().signal)];
  upstream[0].fail(new Error('offline'));
  expect((await Promise.allSettled(waiting)).map(({ status }) => status)).toEqual(['rejected', 'rejected']);
  const retried = fetchOpenRouterModels();
  expect(upstream).toHaveLength(2);
  upstream[1].answer(catalog('two'));
  expect((await retried).map(({ id }) => id)).toEqual(['two']);
});
