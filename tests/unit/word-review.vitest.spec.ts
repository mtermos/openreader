import { describe, expect, test } from 'vitest';
import type { WordBankEntry } from '@/lib/shared/word-bank';
import { applyWordReview, dueWordEntries, recordReviewDay, reviewTranslationMatches } from '@/lib/shared/word-review';

const word: WordBankEntry = {
  id: 'word-actuellement',
  sourceLanguage: 'fr',
  targetLanguage: 'en',
  word: 'actuellement',
  translation: 'currently',
  sentence: 'Il arrive actuellement.',
  score: 1,
  reviewOn: '2026-12-08',
  knowledge: 'learning',
  place: null,
};

describe('scheduled word review', () => {
  test('asks for words that are due, using a match that keeps accents', () => {
    const later: WordBankEntry = { ...word, id: 'word-later', word: 'pain', reviewOn: '2026-12-20' };
    const unscheduled: WordBankEntry = { ...word, id: 'word-new', word: 'livre', reviewOn: null };
    expect(dueWordEntries([word, later, unscheduled], '2026-12-08').map((entry) => entry.word)).toEqual(['actuellement', 'livre']);
    expect(reviewTranslationMatches('currently', 'Currently')).toBe(true);
    expect(reviewTranslationMatches('été', 'ete')).toBe(false);
  });

  test('a correct learning word becomes mastered in a week, and a miss returns tomorrow', () => {
    expect(applyWordReview(word, true, '2026-12-08')).toMatchObject({
      knowledge: 'mastered',
      reviewOn: '2026-12-15',
      score: 2,
    });
    expect(applyWordReview(word, false, '2026-12-08')).toMatchObject({
      knowledge: 'new',
      reviewOn: '2026-12-09',
      score: 1,
    });
  });

  test('the streak counts review days and stays put on the same day', () => {
    expect(recordReviewDay({ streak: 3, lastDay: '2026-12-07' }, '2026-12-08')).toEqual({ streak: 4, lastDay: '2026-12-08' });
    expect(recordReviewDay({ streak: 4, lastDay: '2026-12-08' }, '2026-12-08')).toEqual({ streak: 4, lastDay: '2026-12-08' });
    expect(recordReviewDay({ streak: 4, lastDay: '2026-12-01' }, '2026-12-08')).toEqual({ streak: 1, lastDay: '2026-12-08' });
  });
});
