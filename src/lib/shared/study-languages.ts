import { offerReaderLanguage, READER_LANGUAGES } from '@/lib/shared/reader-languages';
import type { WordBankEntry, WordBankLanguage } from '@/lib/shared/word-bank';

export type StudyLanguages = {
  source: WordBankLanguage;
  targets: WordBankLanguage[];
};

const LANGUAGES = new Set<string>(READER_LANGUAGES.map((language) => language.value));

function language(value: unknown): WordBankLanguage | null {
  return typeof value === 'string' && LANGUAGES.has(value) ? value as WordBankLanguage : null;
}

/** One source language and at least one other target. */
export function normalizeStudyLanguages(value: unknown): StudyLanguages {
  const record = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  const source = language(record.source) ?? 'fr';
  const targets = [...new Set((Array.isArray(record.targets) ? record.targets : []).map(language))]
    .filter((item): item is WordBankLanguage => item !== null && item !== source);
  return { source, targets: targets.length > 0 ? targets : [source === 'en' ? 'fr' : 'en'] };
}

/** Saved words for this source and its target languages. */
export function pairEntries(entries: readonly WordBankEntry[], pair: StudyLanguages): readonly WordBankEntry[] {
  const targets = new Set(pair.targets);
  return entries.filter((entry) => entry.sourceLanguage === pair.source && targets.has(entry.targetLanguage));
}

/**
 * Words the open book should use. A book in the source language uses the
 * chosen targets. Another book keeps every saved word in its own language.
 */
export function entriesForBook(
  entries: readonly WordBankEntry[],
  pair: StudyLanguages,
  bookLanguage: string | null | undefined,
): readonly WordBankEntry[] {
  const source = offerReaderLanguage(bookLanguage);
  if (!source) return entries;
  if (source === pair.source) return pairEntries(entries, pair);
  return entries.filter((entry) => entry.sourceLanguage === source);
}

/**
 * Languages a book can be read beside: every other offered one, whatever is
 * being studied, with the first study target leading.
 */
export function readingTargets(pair: StudyLanguages, bookLanguage: string | null | undefined): readonly WordBankLanguage[] {
  const source = offerReaderLanguage(bookLanguage);
  if (!source) return [];
  const preferred = replayTargets(pair, bookLanguage)[0];
  const others = READER_LANGUAGES.map((language) => language.value).filter((language) => language !== source);
  return [...others.filter((language) => language === preferred), ...others.filter((language) => language !== preferred)];
}

/**
 * Languages a paragraph can be heard in after the book language. A book in
 * the source language uses the chosen targets. Another book uses the other
 * offered languages.
 */
export function replayTargets(pair: StudyLanguages, bookLanguage: string | null | undefined): readonly WordBankLanguage[] {
  const source = offerReaderLanguage(bookLanguage);
  if (!source) return [];
  if (source === pair.source) return pair.targets;
  return READER_LANGUAGES.map((language) => language.value).filter((language) => language !== source);
}
