import { describe, expect, test } from 'vitest';
import { sanitizePreferencesPatch, type PreferenceNormalizationContext } from '@/lib/server/user/preferences-normalize';
import {
  playbackLanguageSpeed,
  rememberLanguageSpeed,
  spokenWordRate,
} from '@/lib/shared/language-playback-speed';
import type { WordBankEntry } from '@/lib/shared/word-bank';

const context: PreferenceNormalizationContext = {
  showAllProviderModels: true,
  sharedProviders: [],
};

describe('a speed for each language', () => {
  test('French can stay slow while English keeps the shared speed', () => {
    const speeds = rememberLanguageSpeed({}, 'fr-FR', 0.8);
    expect(speeds).toEqual({ fr: 0.8 });
    expect(playbackLanguageSpeed(speeds ?? {}, 'fr', 1)).toBe(0.8);
    expect(playbackLanguageSpeed(speeds ?? {}, 'en', 1)).toBe(1);
    expect(playbackLanguageSpeed(speeds ?? {}, 'auto', 1.2)).toBe(1.2);
  });

  test('saving French does not replace a saved English speed', () => {
    expect(rememberLanguageSpeed({ en: 1.5 }, 'ar', 1.2)).toEqual({ en: 1.5, ar: 1.2 });
  });

  test('an unsaved word slows down, and a saved word keeps the language speed', () => {
    const bank: WordBankEntry[] = [{
      id: 'word-actuellement',
      sourceLanguage: 'fr',
      targetLanguage: 'en',
      word: 'actuellement',
      translation: 'currently',
      sentence: '',
      score: 0,
      reviewOn: null,
      knowledge: 'mastered',
      place: null,
    }];
    expect(spokenWordRate(1, bank, 'fr', 'pain')).toBe(0.8);
    expect(spokenWordRate(1, bank, 'fr', 'actuellement,')).toBe(1);
    expect(spokenWordRate(1, [], 'fr', 'pain')).toBe(1);
    expect(spokenWordRate(0.6, bank, 'fr', 'pain')).toBe(0.5);
  });

  test('a saved preference keeps only English, French, and Arabic speeds', () => {
    const { patch } = sanitizePreferencesPatch({
      languagePlaybackSpeeds: { fr: 0.84, en: 9, es: 0.5, ar: 'slow' },
    }, context, { fillMissingProvider: false });
    expect(patch.languagePlaybackSpeeds).toEqual({ fr: 0.8, en: 3 });
  });
});
