import { describe, expect, test } from 'vitest';
import { glossSentence, normalizeSentenceTranslations, sentenceTranslationFor } from '@/lib/shared/sentence-translation';
import type { WordBankEntry } from '@/lib/shared/word-bank';

const documentId = 'a'.repeat(64);
const word: WordBankEntry = {
  id: 'word-actuellement',
  sourceLanguage: 'fr',
  targetLanguage: 'en',
  word: 'actuellement',
  translation: 'currently',
  sentence: '',
  score: 0,
  reviewOn: null,
  knowledge: 'new',
  place: null,
};

describe('sentence translation', () => {
  test('saves a translation with the sentence and keeps one copy for each target', () => {
    const saved = normalizeSentenceTranslations([{
      id: 'sentence-actuellement',
      documentId,
      segmentKey: 'sentence/1',
      source: 'fr',
      target: 'en',
      text: 'Il arrive actuellement.',
      translation: 'He is arriving currently.',
    }, {
      id: 'sentence-again',
      documentId,
      segmentKey: 'sentence/1',
      source: 'fr',
      target: 'en',
      text: 'Il arrive actuellement.',
      translation: 'He arrives now.',
    }]);
    expect(saved).toHaveLength(1);
    expect(sentenceTranslationFor(saved, documentId, 'en', 'Il arrive actuellement.')?.translation).toBe('He is arriving currently.');
    expect(normalizeSentenceTranslations([{ ...saved[0], source: 'fr', target: 'fr' }])).toEqual([]);
  });

  test('a sentence offer starts from saved words and leaves the rest', () => {
    expect(glossSentence('Il arrive actuellement.', [word], 'fr', 'en')).toBe('Il arrive currently.');
    expect(glossSentence('Il arrive demain.', [word], 'fr', 'en')).toBe('');
  });
});
