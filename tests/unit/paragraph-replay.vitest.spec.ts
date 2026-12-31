import { describe, expect, test } from 'vitest';
import {
  paragraphCanReplay,
  paragraphEndCrossed,
  paragraphSentences,
  speakableChunks,
  timeInsideParagraph,
} from '@/lib/client/tts/paragraph-replay';
import { savedParagraphTranslation, type SentenceTranslation } from '@/lib/shared/sentence-translation';

const documentId = 'a'.repeat(64);
const sentences = [
  { ordinal: 0, text: 'Première phrase.', ownerSourceKey: 'p1' },
  { ordinal: 1, text: 'Deuxième phrase.', ownerSourceKey: 'p1' },
  { ordinal: 2, text: 'Next paragraph.', ownerSourceKey: 'p2' },
];

function saved(text: string, translation: string, target: SentenceTranslation['target'] = 'en'): SentenceTranslation {
  return {
    id: `sentence-${translation.length}-${target}`,
    documentId,
    segmentKey: 'sentence/1',
    source: 'fr',
    target,
    text,
    translation,
  };
}

describe('paragraph replay', () => {
  test('a paragraph is one block, then its saved translation, and the clock stays inside it', () => {
    expect(paragraphSentences(sentences, 1).map((sentence) => sentence.ordinal)).toEqual([0, 1]);
    expect(paragraphSentences([{ ...sentences[0], ownerSourceKey: '' }], 0)).toHaveLength(1);
    const translations = [saved('Première phrase. Deuxième phrase.', 'First sentence. Second sentence.')];
    expect(savedParagraphTranslation(translations, documentId, 'en', sentences.slice(0, 2))).toBe('First sentence. Second sentence.');
    expect(savedParagraphTranslation([saved('Première phrase.', 'First.'), saved('Deuxième phrase.', 'Second.')], documentId, 'en', sentences.slice(0, 2))).toBe('First. Second.');
    expect(savedParagraphTranslation([saved('Première phrase.', 'First.')], documentId, 'en', sentences.slice(0, 2))).toBeNull();
    // One recording may hold both sentences, each translated on its own.
    expect(savedParagraphTranslation([saved('Première phrase.', 'First.'), saved('Deuxième phrase.', 'Second.')], documentId, 'en', [{ text: 'Première phrase. Deuxième phrase.' }])).toBe('First. Second.');
  });

  test('the source paragraph ends on a short step, and a seek does not', () => {
    const slots = [
      { ordinal: 0, startMs: 0, endMs: 1000, generated: true, durationSource: 'exact' as const },
      { ordinal: 1, startMs: 1000, endMs: 2200, generated: true, durationSource: 'exact' as const },
    ];
    expect(paragraphCanReplay(slots, sentences.slice(0, 2))).toBe(true);
    expect(paragraphEndCrossed(slots, 1, 2000, 2200)).toBe(true);
    expect(paragraphEndCrossed(slots, 1, 1000, 3000)).toBe(false);
    expect(timeInsideParagraph(slots, 0, 1, 0)).toBe(true);
    expect(timeInsideParagraph(slots, 0, 1, 3000)).toBe(false);
    expect(speakableChunks('one two three', 7)).toEqual(['one two', 'three']);
  });
});
