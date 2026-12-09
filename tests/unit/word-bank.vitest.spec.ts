import { describe, expect, test } from 'vitest';
import { sanitizePreferencesPatch, type PreferenceNormalizationContext } from '@/lib/server/user/preferences-normalize';
import { clozeWorksheet, glossaryGloss, knowledgeForWord, normalizeWordBank, phraseAroundSpeech, wordBankText, wordFromSpeech, wordPlacePath, WORD_BANK_LIMIT } from '@/lib/shared/word-bank';
import { knowledgeMarkSpans } from '@/lib/shared/knowledge-marks';

const context: PreferenceNormalizationContext = { showAllProviderModels: true, sharedProviders: [] };

const actuellement = {
  id: 'word-actuellement',
  sourceLanguage: 'fr',
  targetLanguage: 'en',
  word: 'actuellement',
  translation: 'currently',
  sentence: 'Il arrive actuellement.',
  score: 2,
  reviewOn: '2026-12-20',
  knowledge: 'learning',
};

describe('account word bank', () => {
  test('keeps the word, translation, sentence, score, and review date', () => {
    const [entry] = normalizeWordBank([actuellement]);
    expect(entry).toMatchObject({
      word: 'actuellement',
      translation: 'currently',
      sentence: 'Il arrive actuellement.',
      score: 2,
      reviewOn: '2026-12-20',
      knowledge: 'learning',
    });
    expect(wordBankText([entry!])).toBe('word\ttranslation\tsentence\nactuellement\tcurrently\tIl arrive actuellement.\n');
  });

  test('drops an entry whose languages match, and keeps one copy of a word', () => {
    expect(normalizeWordBank([{ ...actuellement, targetLanguage: 'fr' }])).toEqual([]);
    const bank = normalizeWordBank([
      actuellement,
      { ...actuellement, id: 'word-again', translation: 'now', score: 9 },
    ]);
    expect(bank).toHaveLength(1);
    expect(bank[0]?.translation).toBe('currently');
  });

  test('a saved preference keeps the bank and drops a broken entry', () => {
    const { patch } = sanitizePreferencesPatch({
      wordBank: [actuellement, { id: 'short', word: 'pain', translation: 'bread' }],
    }, context, { fillMissingProvider: false });
    expect(patch.wordBank).toHaveLength(1);
    expect(patch.wordBank?.[0]?.word).toBe('actuellement');
  });

  test('a hover on a French book shows the saved translation and sentence', () => {
    const bank = normalizeWordBank([actuellement, { ...actuellement, id: 'word-english', sourceLanguage: 'en', word: 'actually' }]);
    expect(glossaryGloss(bank, 'Actuellement', 'fr')).toMatchObject({
      translations: [{ language: 'en', translation: 'currently' }],
      sentence: 'Il arrive actuellement.',
    });
    expect(glossaryGloss(bank, 'actuellement', 'en')).toBeNull();
    expect(glossaryGloss(bank, 'librairie', 'fr')).toBeNull();
  });

  test('a new word stays marked ahead of a mastered copy, and the sentence text is unchanged', () => {
    const bank = normalizeWordBank([
      { ...actuellement, knowledge: 'mastered' },
      { ...actuellement, id: 'word-new', targetLanguage: 'ar', knowledge: 'new', translation: 'حاليا' },
    ]);
    expect(knowledgeForWord(bank, 'actuellement', 'fr')).toBe('new');
    expect(knowledgeForWord(bank, 'actuellement', 'en')).toBeNull();
    const text = 'Il arrive actuellement.';
    expect(knowledgeMarkSpans(text, (word) => knowledgeForWord(bank, word, 'fr'))).toEqual([
      { start: text.indexOf('actuellement'), end: text.indexOf('actuellement') + 'actuellement'.length, mark: 'new' },
    ]);
    expect(text).toBe('Il arrive actuellement.');
  });

  test('keeps the sentence place and opens it with the cached audio', () => {
    const documentId = 'a'.repeat(64);
    const [entry] = normalizeWordBank([{
      ...actuellement,
      place: { documentId, readerType: 'html', segmentKey: 'sentence/1' },
    }, {
      ...actuellement,
      id: 'word-bad-place',
      word: 'pain',
      place: { documentId: 'nope', readerType: 'docx', segmentKey: 'sentence/2' },
    }]);
    expect(entry?.place).toEqual({ documentId, readerType: 'html', segmentKey: 'sentence/1' });
    expect(entry && wordPlacePath(entry.place!)).toBe(`/html/${documentId}?at=sentence%2F1&hear=1`);
    const bank = normalizeWordBank([{ ...actuellement, word: 'pain', place: { documentId: 'nope', readerType: 'html', segmentKey: 'sentence/2' } }]);
    expect(bank[0]?.place).toBeNull();
    expect(wordFromSpeech("l'été commence")).toBe("l'été");
    expect(wordFromSpeech('كَتَبَ')).toBe('كَتَبَ');
  });

  test('stops at the account limit', () => {
    const entries = Array.from({ length: WORD_BANK_LIMIT + 5 }, (_, index) => ({
      ...actuellement,
      id: `word-${index.toString().padStart(8, '0')}`,
      word: `mot${index}`,
    }));
    expect(normalizeWordBank(entries)).toHaveLength(WORD_BANK_LIMIT);
  });

  test('saves a short phrase around the word and blanks it on a cloze sheet', () => {
    expect(phraseAroundSpeech('Il arrive actuellement à Paris.', 'actuellement')).toBe('arrive actuellement à Paris');
    expect(clozeWorksheet([actuellement as never])).toBe('1. Il arrive _____.\n\nAnswers\n1. actuellement — currently\n');
  });
});
