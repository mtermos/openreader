import { describe, expect, test } from 'vitest';
import {
  arabicVowelWordBounds,
  hiddenArabicVowelSpans,
  textHasArabicVowelMarks,
} from '@/lib/shared/arabic-vowel-marks';

const word = 'كَتَبَ';

describe('Arabic vowel marks', () => {
  test('finds a marked word and leaves an unmarked word alone', () => {
    expect(textHasArabicVowelMarks(word)).toBe(true);
    expect(textHasArabicVowelMarks('كتب')).toBe(false);
    expect(arabicVowelWordBounds(`قال ${word}.`, 5)).toEqual([4, 10]);
    expect(arabicVowelWordBounds('كتب', 1)).toBeNull();
  });

  test('hides marks until the word or the paragraph asks to see them', () => {
    expect(hiddenArabicVowelSpans(word, [], false)).toEqual([[1, 2], [3, 4], [5, 6]]);
    expect(hiddenArabicVowelSpans(word, [[0, word.length]], false)).toEqual([]);
    expect(hiddenArabicVowelSpans(word, [], true)).toEqual([]);
    expect(word).toBe('كَتَبَ');
  });
});
