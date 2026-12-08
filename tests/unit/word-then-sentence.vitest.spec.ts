import { describe, expect, test } from 'vitest';
import { wordCueStep, wordThenSentenceCue } from '@/lib/client/tts/word-then-sentence';

const words = [
  { startSec: 0.1, endSec: 0.6 },
  { startSec: 0.6, endSec: 1.4 },
];

describe('hear a word, then the sentence', () => {
  test('a word in a generated sentence has a cue, and the whole sentence does not', () => {
    expect(wordThenSentenceCue(10, 3, words, 1)).toEqual({
      sentenceStartSec: 10,
      sentenceEndSec: 13,
      wordStartSec: 10.6,
      wordEndSec: 11.4,
    });
    expect(wordThenSentenceCue(10, 0.5, [{ startSec: 0, endSec: 0.48 }], 0)).toBeNull();
    expect(wordThenSentenceCue(10, 3, words, 4)).toBeNull();
  });

  test('landing on the word replays the sentence, and a late arrival does not', () => {
    const cue = wordThenSentenceCue(10, 3, words, 1)!;
    expect(wordCueStep(cue, 10.7, false, 200)).toBe('start');
    expect(wordCueStep(cue, 11.4, true, 900)).toBe('replay');
    expect(wordCueStep(cue, 10.1, false, 5000)).toBe('cancel');
    expect(wordCueStep(cue, 20, false, 100)).toBe('cancel');
  });
});
