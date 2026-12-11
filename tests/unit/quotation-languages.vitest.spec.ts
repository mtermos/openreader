import { describe, expect, test } from 'vitest';
import { buildTtsSegmentSettingsHash } from '@openreader/tts/segments';
import { quotationRuns, quotationSpeechRuns, stitchQuotationWords } from '@openreader/tts/quotation-languages';

const settings = {
  providerRef: 'kokoro-local',
  providerType: 'kokoro-local' as const,
  ttsModel: 'kokoro',
  voice: 'af_heart',
  nativeSpeed: 1,
};

describe('quotation languages', () => {
  test('keeps a one-language sentence together and joins every run back to the text', () => {
    const samples = [
      ['He crossed the square.', 'en'],
      ['Il traverse la place.', 'fr'],
      ['قرأ الكتاب اليوم.', 'ar'],
      ['The café opened early.', 'en'],
    ] as const;
    for (const [text, language] of samples) {
      const runs = quotationRuns(text, language);
      expect(runs.map((run) => run.text).join('')).toBe(text);
      expect(quotationSpeechRuns(text, language)).toBeNull();
    }
  });

  test('speaks a French quotation and an Arabic word inside an English sentence', () => {
    const quoted = 'He said «bonjour le monde» today.';
    const runs = quotationRuns(quoted, 'en');
    expect(runs.map((run) => run.language)).toEqual(['en', 'fr', 'en']);
    expect(runs.map((run) => run.text).join('')).toBe(quoted);
    expect(quotationSpeechRuns(quoted, 'en')).toEqual(runs);

    const arabic = 'Read كتاب today.';
    const arabicRuns = quotationRuns(arabic, 'en');
    expect(arabicRuns.map((run) => run.language)).toEqual(['en', 'ar', 'en']);
    expect(arabicRuns.map((run) => run.text).join('')).toBe(arabic);
  });

  test('an English quotation with a word French also spells stays English', () => {
    expect(quotationSpeechRuns('“Pour me a drink,” he said.', 'en')).toBeNull();
    expect(quotationSpeechRuns('“Yes, ma,” she said.', 'en')).toBeNull();
    expect(quotationRuns('She wrote “pour tout le monde” on it.', 'en').map((run) => run.language)).toEqual(['en', 'fr', 'en']);
  });

  test('a quotation that fills the sentence still leaves the document language', () => {
    const text = '«the cat was here»';
    const runs = quotationSpeechRuns(text, 'fr');
    expect(runs).toEqual([{ text, language: 'en', start: 0, end: text.length }]);
    expect(quotationSpeechRuns('«bonjour le monde»', 'fr')).toBeNull();
  });

  test('stitches each piece onto one timeline', () => {
    expect(stitchQuotationWords([
      { text: 'He said', language: 'en', durationSec: 1, words: [{ word: 'He', start: 0.1, end: 0.4 }] },
      { text: 'bonjour', language: 'fr', durationSec: 1, words: null },
    ])).toEqual([
      { word: 'He', start: 0.1, end: 0.4 },
      { word: 'bonjour', start: 1, end: 2 },
    ]);
  });

  test('turning quotations on changes the audio key, and leaving them off does not', () => {
    const plain = buildTtsSegmentSettingsHash(settings);
    expect(buildTtsSegmentSettingsHash({ ...settings, speechText: { citations: false, brackets: 'off' } })).toBe(plain);
    expect(buildTtsSegmentSettingsHash({ ...settings, speechText: { citations: false, brackets: 'off', quotations: false } })).toBe(plain);
    expect(buildTtsSegmentSettingsHash({ ...settings, speechText: { citations: false, brackets: 'off', quotations: true } })).not.toBe(plain);
  });
});
