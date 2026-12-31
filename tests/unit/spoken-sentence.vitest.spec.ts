import { describe, expect, test } from 'vitest';
import { locateSentence } from '@/lib/client/reader/locate-sentence';
import { sentenceSpans, spokenSentence, type SpokenPosition } from '@/lib/shared/spoken-sentence';

const TEXT = 'Mr. Gale woke. It was late! Who was there?';
const words = Array.from(TEXT.matchAll(/\S+/gu), (match, index) => ({
  text: match[0], startSec: index, endSec: index + 0.8, charStart: match.index, charEnd: match.index + match[0].length,
}));
const alignment = { sentenceIndex: 0, sentence: TEXT, words };
const at = (position: Partial<SpokenPosition>, text = TEXT) => spokenSentence(text, sentenceSpans(text), {
  alignment: undefined, wordIndex: null, elapsedSec: 0, durationSec: 9, ...position,
})?.text;

describe('the sentence being spoken', () => {
  test('is the one around the spoken word', () => {
    expect(at({ alignment, wordIndex: 0 })).toBe('Mr. Gale woke.');
    expect(at({ alignment, wordIndex: 3 })).toBe('It was late!');
    expect(at({ alignment, wordIndex: 8 })).toBe('Who was there?');
  });

  test('stays the same between two words and in the pause after the last', () => {
    expect(at({ alignment, elapsedSec: 5.9 })).toBe('It was late!');
    expect(at({ alignment, elapsedSec: 9.5 })).toBe('Who was there?');
  });

  test('follows the share of time heard until words are timed', () => {
    expect(at({ elapsedSec: 1 })).toBe('Mr. Gale woke.');
    expect(at({ elapsedSec: 4.5 })).toBe('It was late!');
    expect(at({ elapsedSec: 8 })).toBe('Who was there?');
  });

  test('is the first one while the playhead is elsewhere', () => {
    expect(at({ elapsedSec: -30 })).toBe('Mr. Gale woke.');
    expect(at({ elapsedSec: 400 })).toBe('Mr. Gale woke.');
    expect(at({ elapsedSec: 0, durationSec: 0 })).toBe('Mr. Gale woke.');
    expect(at({}, '')).toBeUndefined();
  });
});

describe('a sentence in rendered text', () => {
  const [, second] = sentenceSpans(TEXT);
  const shown = (rendered: string) => {
    const span = locateSentence(TEXT, second, rendered, 'en');
    return span && rendered.slice(span.start, span.end);
  };

  test('is found through other spacing, lost outer marks and a rewritten word', () => {
    expect(shown(TEXT)).toBe('It was late!');
    expect(shown('Mr. Gale\n woke.  It   was late! Who was there?')).toBe('It   was late!');
    expect(shown('Mr. Gale woke. It was late! Who was there')).toBe('It was late!');
    expect(shown('Mister Gale woke. It was late! Who was here')).toBe('It was late!');
  });
});
