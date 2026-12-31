import { describe, expect, test } from 'vitest';
import { entriesForBook, normalizeStudyLanguages, pairEntries, readingTargets, replayTargets } from '@/lib/shared/study-languages';
import type { WordBankEntry } from '@/lib/shared/word-bank';

const word = (source: WordBankEntry['sourceLanguage'], target: WordBankEntry['targetLanguage'], id: string): WordBankEntry => ({
  id,
  sourceLanguage: source,
  targetLanguage: target,
  word: 'actuellement',
  translation: target,
  sentence: '',
  score: 0,
  reviewOn: null,
  knowledge: 'new',
  place: null,
});

const bank = [
  word('fr', 'en', 'word-english'),
  word('fr', 'ar', 'word-arabic'),
  word('en', 'fr', 'word-from-english'),
];

describe('source and target languages', () => {
  test('keeps one source and one or more other targets', () => {
    expect(normalizeStudyLanguages({ source: 'fr', targets: ['en', 'fr', 'ar', 'en'] })).toEqual({
      source: 'fr',
      targets: ['en', 'ar'],
    });
    expect(normalizeStudyLanguages({ source: 'nope', targets: [] })).toEqual({ source: 'fr', targets: ['en'] });
  });

  test('a French book uses the chosen targets, and an English book keeps its own words', () => {
    const pair = normalizeStudyLanguages({ source: 'fr', targets: ['en'] });
    expect(pairEntries(bank, pair).map((entry) => entry.id)).toEqual(['word-english']);
    expect(entriesForBook(bank, pair, 'fr').map((entry) => entry.id)).toEqual(['word-english']);
    expect(entriesForBook(bank, pair, 'en').map((entry) => entry.id)).toEqual(['word-from-english']);
    expect(replayTargets(pair, 'fr')).toEqual(['en']);
    expect(replayTargets(pair, 'en')).toEqual(['ar', 'fr']);
  });

  test('a book can be read beside every other language, the studied one first', () => {
    const pair = normalizeStudyLanguages({ source: 'fr', targets: ['en'] });
    expect(readingTargets(pair, 'fr')).toEqual(['en', 'ar']);
    expect(readingTargets(pair, 'ar-EG')).toEqual(['en', 'fr']);
    expect(readingTargets(normalizeStudyLanguages({ source: 'fr', targets: ['ar'] }), 'fr')).toEqual(['ar', 'en']);
    expect(readingTargets(pair, 'de')).toEqual([]);
  });
});