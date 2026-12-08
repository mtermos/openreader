/** Arabic vowel marks (tashkeel) and related Quranic annotation marks. */
const ARABIC_VOWEL_MARK = /[\u064B-\u065F\u0670\u06D6-\u06ED]/u;
const WORD_CHAR = /[\p{L}\p{M}]/u;

export function textHasArabicVowelMarks(text: string): boolean {
  return ARABIC_VOWEL_MARK.test(text);
}

/** Half-open offsets of vowel marks. The source string is never rewritten. */
export function arabicVowelMarkSpans(text: string): Array<[number, number]> {
  const spans: Array<[number, number]> = [];
  for (let index = 0; index < text.length; index += 1) {
    if (ARABIC_VOWEL_MARK.test(text[index] ?? '')) spans.push([index, index + 1]);
  }
  return spans;
}

/**
 * The word around `index`, when that word carries a vowel mark.
 * A mark-free word returns null so revealing it would change nothing.
 */
export function arabicVowelWordBounds(text: string, index: number): [number, number] | null {
  if (text.length === 0 || index < 0 || index > text.length) return null;
  const cursor = Math.min(index, text.length - 1);
  if (!WORD_CHAR.test(text[cursor] ?? '')) return null;
  let start = cursor;
  let end = cursor + 1;
  while (start > 0 && WORD_CHAR.test(text[start - 1] ?? '')) start -= 1;
  while (end < text.length && WORD_CHAR.test(text[end] ?? '')) end += 1;
  const word = text.slice(start, end);
  return textHasArabicVowelMarks(word) ? [start, end] : null;
}

/** Vowel marks that stay hidden. A revealed word or paragraph shows its marks. */
export function hiddenArabicVowelSpans(
  text: string,
  revealedWords: readonly (readonly [number, number])[],
  paragraphRevealed: boolean,
): Array<[number, number]> {
  if (paragraphRevealed) return [];
  return arabicVowelMarkSpans(text).filter(([start, end]) =>
    !revealedWords.some(([wordStart, wordEnd]) => start >= wordStart && end <= wordEnd));
}
