import { describe, expect, test } from 'vitest';
import { studyPairs, wordListImport } from '@/lib/shared/study-text';
import { wordBankText, type WordBankEntry } from '@/lib/shared/word-bank';

const entry: WordBankEntry = {
  id: 'word-actuellement',
  sourceLanguage: 'fr',
  targetLanguage: 'en',
  word: 'actuellement',
  translation: 'currently',
  sentence: 'Il arrive actuellement.',
  score: 0,
  reviewOn: null,
  knowledge: 'new',
  place: null,
};

describe('study a text file', () => {
  test('reads a word list and the bank text file', () => {
    expect(studyPairs('actuellement - currently\npain - bread')).toEqual([
      { word: 'actuellement', translation: 'currently', sentence: '' },
      { word: 'pain', translation: 'bread', sentence: '' },
    ]);
    expect(studyPairs(wordBankText([entry]))).toEqual([
      { word: 'actuellement', translation: 'currently', sentence: 'Il arrive actuellement.' },
    ]);
  });

  test('reads a source line followed by a target line', () => {
    expect(studyPairs('Bonjour\nHello\n\nMerci\nThank you')).toEqual([
      { word: 'Bonjour', translation: 'Hello', sentence: '' },
      { word: 'Merci', translation: 'Thank you', sentence: '' },
    ]);
  });

  test('leaves ordinary prose alone', () => {
    expect(studyPairs('The cat sat on the mat. It was a fine day, and the sun stayed out.')).toBeNull();
    expect(studyPairs('Chapter 1\n\nThe cat sat on the mat and looked at the rain.')).toBeNull();
  });
});

describe('import a word list', () => {
  test('takes a word alone on a line, to be translated, beside words with translations', () => {
    expect(wordListImport('chat\nchien\nmaison\npain')).toEqual([
      { word: 'chat', translation: '', sentence: '' },
      { word: 'chien', translation: '', sentence: '' },
      { word: 'maison', translation: '', sentence: '' },
      { word: 'pain', translation: '', sentence: '' },
    ]);
    expect(wordListImport('- pain - bread\n- tout de suite')).toEqual([
      { word: 'pain', translation: 'bread', sentence: '' },
      { word: 'tout de suite', translation: '', sentence: '' },
    ]);
  });

  test('still reads a parallel text in line pairs, and leaves prose alone', () => {
    expect(wordListImport('Bonjour\nHello\n\nMerci\nThank you')).toEqual([
      { word: 'Bonjour', translation: 'Hello', sentence: '' },
      { word: 'Merci', translation: 'Thank you', sentence: '' },
    ]);
    expect(wordListImport('The cat sat on the mat. It was a fine day, and the sun stayed out.')).toBeNull();
  });
});
