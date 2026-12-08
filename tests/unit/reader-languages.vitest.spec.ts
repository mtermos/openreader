import { describe, expect, test } from 'vitest';
import { READER_LANGUAGES, keepReaderKokoroVoices, offerReaderLanguage } from '@/lib/shared/reader-languages';

describe('reader languages', () => {
  test('offers English, Arabic, and French, with English first and unchanged', () => {
    expect(READER_LANGUAGES).toEqual([
      { value: 'en', label: 'English' },
      { value: 'ar', label: 'Arabic' },
      { value: 'fr', label: 'French' },
    ]);
  });

  test('offers a detected English, French, or Arabic tag and nothing else', () => {
    expect(offerReaderLanguage('fr-FR')).toBe('fr');
    expect(offerReaderLanguage('ar')).toBe('ar');
    expect(offerReaderLanguage('en-US')).toBe('en');
    expect(offerReaderLanguage('tr')).toBeNull();
    expect(offerReaderLanguage('es')).toBeNull();
    expect(offerReaderLanguage(null)).toBeNull();
    expect(offerReaderLanguage('  ')).toBeNull();
    expect(offerReaderLanguage('not-a-language')).toBeNull();
  });

  test('keeps English and French Kokoro voices and drops the others', () => {
    expect(keepReaderKokoroVoices([
      'af_heart', 'bf_emma', 'ff_siwis', 'ef_dora', 'hf_alpha', 'if_sara', 'jf_alpha', 'pf_dora', 'zf_xiaobei', 'alloy',
    ])).toEqual(['af_heart', 'bf_emma', 'ff_siwis', 'alloy']);
  });
});
