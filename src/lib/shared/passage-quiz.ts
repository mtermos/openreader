import { offerReaderLanguage } from '@/lib/shared/reader-languages';
import type { WordBankEntry } from '@/lib/shared/word-bank';

export type QuizMode = 'pick' | 'blank' | 'type';

export type QuizItem = {
  id: string;
  word: string;
  translation: string;
  sentence: string;
  blank: string;
  choices: string[];
};

function fold(word: string): string {
  return word.normalize('NFC').toLocaleLowerCase('fr').normalize('NFD').replace(/\p{M}/gu, '');
}

function passageHasWord(passage: string, word: string): boolean {
  const target = fold(word);
  if (!target) return false;
  const tokens = fold(passage).match(/[\p{L}\p{M}\p{N}'’-]+/gu) ?? [];
  return tokens.some((token) => token === target);
}

/** The sentence in the passage that contains the word, or the saved sentence. */
function sentenceFor(passage: string, entry: WordBankEntry): string {
  const parts = passage.split(/(?<=[.!?؟])\s+/u).map((part) => part.trim()).filter(Boolean);
  return parts.find((part) => passageHasWord(part, entry.word)) ?? (entry.sentence || entry.word);
}

/** Hide the saved word. Matching ignores case and Arabic vowel marks. */
export function blankWord(sentence: string, word: string): string {
  const target = fold(word);
  if (!target) return sentence;
  return sentence.replace(/[\p{L}\p{M}][\p{L}\p{M}\p{N}'’-]*/gu, (token) => fold(token) === target ? '____' : token);
}

function rotate<T>(items: readonly T[], by: number): T[] {
  const count = items.length;
  if (count === 0) return [];
  const shift = ((by % count) + count) % count;
  return [...items.slice(shift), ...items.slice(0, shift)];
}

/** The translation, plus other saved translations, in a stable order. */
export function quizChoices(correct: string, pool: readonly string[], word: string): string[] {
  const seen = new Set<string>([fold(correct)]);
  const others: string[] = [];
  for (const choice of pool) {
    const key = fold(choice);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    others.push(choice.trim());
    if (others.length >= 3) break;
  }
  let hash = 0;
  for (const char of word) hash = (hash + char.charCodeAt(0)) % 997;
  return rotate([correct, ...others], hash);
}

/** Saved words of this language that occur in the passage. */
export function quizItems(
  passage: string,
  entries: readonly WordBankEntry[],
  sourceLanguage: string | null | undefined,
): QuizItem[] {
  const source = offerReaderLanguage(sourceLanguage);
  if (!source || !passage.trim()) return [];
  const items: QuizItem[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    if (entry.sourceLanguage !== source || !passageHasWord(passage, entry.word)) continue;
    const key = `${entry.targetLanguage}:${fold(entry.word)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const sentence = sentenceFor(passage, entry);
    items.push({
      id: entry.id,
      word: entry.word,
      translation: entry.translation,
      sentence,
      blank: blankWord(sentence, entry.word),
      choices: quizChoices(entry.translation, entries.map((item) => item.translation), entry.word),
    });
    if (items.length >= 12) break;
  }
  return items;
}

export function textBetweenOrdinals(
  segments: readonly { ordinal: number; text: string }[],
  start: number,
  end: number,
): string {
  return segments
    .filter((segment) => segment.ordinal >= start && segment.ordinal <= end)
    .map((segment) => segment.text.replace(/\s+/gu, ' ').trim())
    .filter(Boolean)
    .join(' ');
}
