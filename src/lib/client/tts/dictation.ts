const ARABIC_VOWEL_MARK = /[\u064B-\u065F\u0670\u06D6-\u06ED]/gu;

/**
 * The words that count. French accents stay. Arabic letters stay, and vowel
 * marks do not, because they are optional on the letters.
 */
export function dictationAnswer(text: string): string {
  return text
    .normalize('NFC')
    .replace(ARABIC_VOWEL_MARK, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/ +/g, ' ')
    .toLocaleLowerCase('fr');
}

export function dictationMatches(expected: string, typed: string): boolean {
  const answer = dictationAnswer(expected);
  if (!answer) return false;
  return dictationAnswer(typed) === answer;
}
