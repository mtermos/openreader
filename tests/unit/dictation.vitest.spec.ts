import { describe, expect, test } from 'vitest';
import { dictationMatches } from '@/lib/client/tts/dictation';

describe('dictation', () => {
  test('keeps French accents and ignores punctuation and case', () => {
    expect(dictationMatches("L'été arrive.", "l'été arrive")).toBe(true);
    expect(dictationMatches("L'été arrive.", "l'ete arrive")).toBe(false);
  });

  test('keeps Arabic letters and ignores vowel marks', () => {
    expect(dictationMatches('قال كَتَبَ.', 'قال كتب')).toBe(true);
    expect(dictationMatches('قال كَتَبَ.', 'qala kataba')).toBe(false);
  });

  test('an empty answer does not match', () => {
    expect(dictationMatches('The cat sat.', '')).toBe(false);
    expect(dictationMatches('...', '...')).toBe(false);
  });
});
