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

export type SectionQuiz = {
  id: string;
  correct: number;
  asked: number;
  streak: number;
};

const SECTION_LIMIT = 80;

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

/** A stable id for a chapter, highlight, or selected passage. */
export function quizSectionId(kind: 'chapter' | 'highlight' | 'passage', documentId: string, key: string): string | null {
  const body = `${kind}:${documentId}:${key}`.toLowerCase().replace(/[^a-z0-9:_-]+/g, '-').replace(/-+/g, '-').slice(0, 160);
  return /^[a-z0-9:_-]{8,160}$/.test(body) ? body : null;
}

export function passageSectionKey(passage: string): string {
  let hash = 0x811c9dc5;
  const value = fold(passage).slice(0, 400);
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

function sectionFrom(value: unknown): SectionQuiz | null {
  if (!value || typeof value !== 'object') return null;
  const record = value as Record<string, unknown>;
  const id = typeof record.id === 'string' && /^[a-z0-9:_-]{8,160}$/.test(record.id) ? record.id : '';
  if (!id) return null;
  const count = (raw: unknown) => typeof raw === 'number' && Number.isFinite(raw) ? Math.min(10000, Math.max(0, Math.round(raw))) : 0;
  return { id, correct: count(record.correct), asked: count(record.asked), streak: count(record.streak) };
}

export function normalizeSectionQuizzes(value: unknown): SectionQuiz[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const sections: SectionQuiz[] = [];
  for (const item of value) {
    const section = sectionFrom(item);
    if (!section || seen.has(section.id)) continue;
    seen.add(section.id);
    sections.push(section);
    if (sections.length >= SECTION_LIMIT) break;
  }
  return sections;
}

/** The section score counts answers. The streak is correct answers in a row. */
export function recordSectionAnswer(sections: readonly SectionQuiz[], id: string, correct: boolean): SectionQuiz[] {
  const current = sections.find((section) => section.id === id) ?? { id, correct: 0, asked: 0, streak: 0 };
  const next: SectionQuiz = {
    id,
    asked: current.asked + 1,
    correct: current.correct + (correct ? 1 : 0),
    streak: correct ? current.streak + 1 : 0,
  };
  return normalizeSectionQuizzes([next, ...sections.filter((section) => section.id !== id)]);
}
