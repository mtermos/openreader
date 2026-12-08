import { describe, expect, test } from 'vitest';
import {
  quizItems,
  quizSectionId,
  recordSectionAnswer,
  textBetweenOrdinals,
} from '@/lib/shared/passage-quiz';
import type { WordBankEntry } from '@/lib/shared/word-bank';

const entry = (word: string, translation: string, id: string): WordBankEntry => ({
  id,
  sourceLanguage: 'fr',
  targetLanguage: 'en',
  word,
  translation,
  sentence: '',
  score: 0,
  reviewOn: null,
  knowledge: 'new',
  place: null,
});

const bank = [
  entry('actuellement', 'currently', 'word-actuellement'),
  entry('pain', 'bread', 'word-pain'),
  entry('livre', 'book', 'word-livre'),
];

describe('passage quiz', () => {
  test('asks for saved words in the passage, as a choice, a blank, or the word itself', () => {
    const items = quizItems('Il arrive actuellement. Le pain est bon, pas la campagne.', bank, 'fr');
    expect(items.map((item) => item.word)).toEqual(['actuellement', 'pain']);
    expect(items[0]?.blank).toBe('Il arrive ____.');
    expect(items[0]?.choices).toContain('currently');
    expect(items[0]?.choices).toContain('bread');
    expect(quizItems('The book is ready.', bank, 'en')).toEqual([]);
  });

  test('a chapter is the sentences between its ordinals', () => {
    expect(textBetweenOrdinals([
      { ordinal: 0, text: 'Before.' },
      { ordinal: 1, text: 'Pain.' },
      { ordinal: 2, text: 'After.' },
    ], 1, 1)).toBe('Pain.');
  });

  test('a section keeps its score, and a miss resets the streak', () => {
    const id = quizSectionId('chapter', 'a'.repeat(64), '1-4');
    expect(id).toBe(`chapter:${'a'.repeat(64)}:1-4`);
    const once = recordSectionAnswer([], id!, true);
    expect(once[0]).toMatchObject({ correct: 1, asked: 1, streak: 1 });
    expect(recordSectionAnswer(once, id!, false)[0]).toMatchObject({ correct: 1, asked: 2, streak: 0 });
    expect(recordSectionAnswer(once, 'nope', true)).toEqual(once);
  });
});
