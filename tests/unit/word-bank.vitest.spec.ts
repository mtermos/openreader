import { describe, expect, test } from 'vitest';
import { sanitizePreferencesPatch, type PreferenceNormalizationContext } from '@/lib/server/user/preferences-normalize';
import { ankiDeckText, clozeWorksheet, filterWordBank, glossaryGloss, importWordList, knowledgeForWord, nextWordKnowledge, normalizeWordBank, phraseAroundSpeech, wordBankSummary, wordBankText, wordFromSpeech, wordPlacePath, WORD_BANK_LIMIT, type WordBankEntry } from '@/lib/shared/word-bank';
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

describe('word bank tools', () => {
  const entry = (id: string, word: string, translation: string, extra: Partial<WordBankEntry> = {}): WordBankEntry => ({
    id: `entry-${id}-0000`,
    sourceLanguage: 'fr',
    targetLanguage: 'en',
    word,
    translation,
    sentence: '',
    score: 0,
    reviewOn: null,
    knowledge: 'new',
    place: null,
    ...extra,
  });
  const bank = [
    entry('a', 'maison', 'house', { sentence: 'La vieille maison.', knowledge: 'mastered', reviewOn: '2026-12-20' }),
    entry('b', 'fenêtre', 'window', { knowledge: 'learning', reviewOn: '2026-12-11' }),
    entry('c', 'chemin', 'path'),
  ];

  test('the summary counts each knowledge level and what is due today', () => {
    expect(wordBankSummary(bank, '2026-12-11')).toEqual({ total: 3, new: 1, learning: 1, mastered: 1, due: 2 });
    expect(wordBankSummary([], '2026-12-11')).toEqual({ total: 0, new: 0, learning: 0, mastered: 0, due: 0 });
  });

  test('search ignores case and accents and reads the sentence too', () => {
    expect(filterWordBank(bank, 'FENETRE', 'all').map((item) => item.word)).toEqual(['fenêtre']);
    expect(filterWordBank(bank, 'vieille', 'all').map((item) => item.word)).toEqual(['maison']);
    expect(filterWordBank(bank, ' ', 'learning').map((item) => item.word)).toEqual(['fenêtre']);
    expect(filterWordBank(bank, 'house', 'new')).toEqual([]);
  });

  test('knowledge steps through new, learning, mastered, and back', () => {
    expect(nextWordKnowledge('new')).toBe('learning');
    expect(nextWordKnowledge('learning')).toBe('mastered');
    expect(nextWordKnowledge('mastered')).toBe('new');
  });

  test('the Anki deck is tab separated with headers Anki reads', () => {
    const deck = ankiDeckText([entry('d', 'porte', 'door', { sentence: 'Ouvre\tla\nporte.' })]);
    expect(deck).toBe('#separator:tab\n#html:false\n#columns:Front\tBack\tSentence\tTags\n#tags column:4\nporte\tdoor\tOuvre la porte.\topenreader fr-en\n');
  });

  test('importing a list keeps saved words as they are and reports what was added', () => {
    let next = 0;
    const result = importWordList(bank, [
      { word: 'Maison', translation: 'home', sentence: '' },
      { word: 'jardin', translation: 'garden', sentence: 'Le jardin est grand.' },
      { word: '', translation: 'nothing', sentence: '' },
    ], 'fr', 'en', () => `imported-${next++}-0000`);
    expect(result.added).toBe(1);
    expect(result.skipped).toBe(2);
    expect(result.entries.map((item) => item.word)).toEqual(['maison', 'fenêtre', 'chemin', 'jardin']);
    expect(result.entries[0]?.translation).toBe('house');
    expect(result.entries[3]).toMatchObject({ sourceLanguage: 'fr', targetLanguage: 'en', knowledge: 'new', reviewOn: null, sentence: 'Le jardin est grand.' });
  });

  test('a full bank skips the rest of an import', () => {
    const full = Array.from({ length: WORD_BANK_LIMIT }, (_, index) => entry(String(index), `mot${index}`, `word${index}`));
    const result = importWordList(full, [{ word: 'nouveau', translation: 'new', sentence: '' }], 'fr', 'en', () => 'imported-full-0000');
    expect(result).toMatchObject({ added: 0, skipped: 1 });
    expect(result.entries).toHaveLength(WORD_BANK_LIMIT);
  });
});
