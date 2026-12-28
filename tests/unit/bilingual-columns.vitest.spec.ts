import { describe, expect, test } from 'vitest';
import {
  BILINGUAL_TRANSLATE_MAX_LINES,
  bilingualLines,
  columnIsSpeaking,
  linesToTranslate,
  withSuggestedTranslations,
} from '@/lib/shared/bilingual-columns';
import type { SentenceTranslation } from '@/lib/shared/sentence-translation';

const documentId = 'b'.repeat(64);
const sentences = [
  { ordinal: 0, text: 'Première phrase.', ownerSourceKey: 'p1' },
  { ordinal: 1, text: 'Deuxième phrase.', ownerSourceKey: 'p1' },
];

function saved(text: string, translation: string): SentenceTranslation {
  return {
    id: `sentence-${translation.length}-en`,
    documentId,
    segmentKey: 'sentence/1',
    source: 'fr',
    target: 'en',
    text,
    translation,
  };
}

describe('side by side', () => {
  test('pairs each sentence with its translation, and highlights the speaking column', () => {
    const lines = bilingualLines(sentences, [
      saved('Première phrase.', 'First sentence.'),
      saved('Deuxième phrase.', 'Second sentence.'),
    ], documentId, 'en');
    expect(lines.map((line) => line.translation)).toEqual(['First sentence.', 'Second sentence.']);
    expect(columnIsSpeaking('source', 'source', 1, 1)).toBe(true);
    expect(columnIsSpeaking('source', 'target', 1, 1)).toBe(false);
    expect(columnIsSpeaking('target', 'target', 0, 0)).toBe(true);
    expect(columnIsSpeaking('target', 'source', 0, 0)).toBe(false);
  });

  test('a translation saved for the whole paragraph stays one row', () => {
    const lines = bilingualLines(sentences, [
      saved('Première phrase. Deuxième phrase.', 'First sentence. Second sentence.'),
    ], documentId, 'en');
    expect(lines).toEqual([{
      ordinal: 0,
      source: 'Première phrase. Deuxième phrase.',
      translation: 'First sentence. Second sentence.',
    }]);
  });
});

describe('side by side with the translator', () => {
  test('fills only the lines without a saved translation, and asks for each sentence once', () => {
    const lines = [
      { ordinal: 1, source: 'Bonjour.', translation: 'Hello (saved).' },
      { ordinal: 2, source: 'Merci.', translation: null },
      { ordinal: 3, source: 'Merci.', translation: null },
      { ordinal: 4, source: 'Au revoir.', translation: null },
    ];
    expect(linesToTranslate(lines)).toEqual(['Merci.', 'Au revoir.']);
    const filled = withSuggestedTranslations(lines, (text) => (text === 'Merci.' ? 'Thank you.' : text === 'Bonjour.' ? 'Hi.' : null));
    expect(filled.map((line) => [line.translation, line.suggested ?? false])).toEqual([
      ['Hello (saved).', false],
      ['Thank you.', true],
      ['Thank you.', true],
      [null, false],
    ]);
    const many = Array.from({ length: 30 }, (_, index) => ({ ordinal: index, source: `Phrase ${index}.`, translation: null }));
    expect(linesToTranslate(many)).toHaveLength(BILINGUAL_TRANSLATE_MAX_LINES);
  });
});
