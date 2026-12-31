import { describe, expect, test, vi } from 'vitest';
import type { TranslationAnswer, TranslationQuery } from '@/lib/client/api/translate';
import { SplitTranslations } from '@/lib/client/reader/split-translations';

type Call = { text: string; answer: (answer: TranslationAnswer) => void };

function translator() {
  const calls: Call[] = [];
  const translate = (query: TranslationQuery) => new Promise<TranslationAnswer>((resolve) => {
    calls.push({ text: query.text, answer: resolve });
  });
  return { calls, queue: new SplitTranslations({ source: 'en', target: 'fr' }, translate) };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const translated = (translation: string): TranslationAnswer => ({ kind: 'translated', translation });

describe('translations of the open book', () => {
  test('one request at a time, in the order the reader needs them', async () => {
    const { calls, queue } = translator();
    const heard = vi.fn();
    queue.subscribe(heard);
    queue.want(['One.', 'Two.']);
    expect(calls.map((call) => call.text)).toEqual(['One.']);
    calls[0].answer(translated('Un.'));
    await settle();
    expect(queue.get('One.')).toBe('Un.');
    expect(heard).toHaveBeenCalledTimes(1);
    expect(calls.map((call) => call.text)).toEqual(['One.', 'Two.']);
  });

  test('a jump is served next, and the answer under way is kept', async () => {
    const { calls, queue } = translator();
    queue.want(['One.', 'Two.']);
    queue.want(['Far away.']);
    expect(calls.map((call) => call.text)).toEqual(['One.']);
    calls[0].answer(translated('Un.'));
    await settle();
    expect(queue.get('One.')).toBe('Un.');
    expect(calls.map((call) => call.text)).toEqual(['One.', 'Far away.']);
  });

  test('a sentence already answered is not asked for again', async () => {
    const { calls, queue } = translator();
    queue.want(['One.']);
    calls[0].answer(translated('Un.'));
    await settle();
    queue.want(['One.']);
    await settle();
    expect(calls).toHaveLength(1);
  });

  test('one failure is skipped, three in a row stop with the reason until retried', async () => {
    const { calls, queue } = translator();
    queue.want(['1a', '2a', '3a', '4a', '5a', '6a']);
    const answers: TranslationAnswer[] = [
      { kind: 'failed' }, translated('deux'), { kind: 'failed' }, { kind: 'failed' }, { kind: 'failed', reason: 'Daily limit reached.' },
    ];
    for (const [index, answer] of answers.entries()) {
      calls[index].answer(answer);
      await settle();
    }
    expect(queue.hasFailed('1a')).toBe(true);
    expect(queue.snapshot().failure).toEqual({ reason: 'Daily limit reached.' });
    expect(calls).toHaveLength(5);
    queue.retry();
    expect(queue.snapshot().failure).toBeNull();
    expect(calls.at(-1)?.text).toBe('1a');
  });

  test('while the translator downloads it says so and asks for the same sentence again', async () => {
    vi.useFakeTimers();
    try {
      const { calls, queue } = translator();
      queue.want(['One.']);
      calls[0].answer({ kind: 'downloading', downloadedBytes: 10 * 1_048_576, totalBytes: 100 * 1_048_576 });
      await vi.advanceTimersByTimeAsync(0);
      expect(queue.snapshot().note).toContain('10 of 100 MB');
      // A page turned meanwhile must not start a second request beside this one.
      queue.want(['One.', 'Two.']);
      expect(calls).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(1_000);
      expect(calls.map((call) => call.text)).toEqual(['One.', 'One.']);
      calls[1].answer(translated('Un.'));
      await vi.advanceTimersByTimeAsync(0);
      expect(queue.snapshot().note).toBe('');
    } finally {
      vi.useRealTimers();
    }
  });

  test('closing asks for nothing more, and a passage over the request limit is shown as written', async () => {
    const { calls, queue } = translator();
    const long = 'a'.repeat(2_001);
    queue.want([long, 'One.', 'Two.']);
    expect(queue.get(long)).toBe(long);
    queue.stop();
    calls[0].answer(translated('Un.'));
    await settle();
    expect(calls).toHaveLength(1);
  });
});
