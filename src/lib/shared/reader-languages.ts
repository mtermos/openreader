import { getKokoroVoiceLanguages, normalizeOptionalLanguageTag, toBaseLanguageCode } from '@openreader/tts/language';

/**
 * Languages this installation offers. English keeps its existing code and
 * label; Arabic and French are the other two. Speech for English is unchanged.
 */
export const READER_LANGUAGES = [
  { value: 'en', label: 'English' },
  { value: 'ar', label: 'Arabic' },
  { value: 'fr', label: 'French' },
] as const;

const READER_LANGUAGE_BASES = new Set<string>(READER_LANGUAGES.map((language) => language.value));

/** Arabic script reads right to left. Other offered languages stay left to right. */
export function readerLanguageIsArabic(language: string | null | undefined): boolean {
  const canonical = normalizeOptionalLanguageTag(language);
  return canonical !== null && toBaseLanguageCode(canonical) === 'ar';
}

/** French narration and French false-friend warnings share this base. */
export function readerLanguageIsFrench(language: string | null | undefined): boolean {
  const canonical = normalizeOptionalLanguageTag(language);
  return canonical !== null && toBaseLanguageCode(canonical) === 'fr';
}

/**
 * Automatic detection may recognise many languages. The reader offers only
 * English, French, and Arabic. A declared tag (file metadata, a catalog hint)
 * is left untouched by the caller. French stays `fr`, the same code narration
 * already uses.
 */
export function offerReaderLanguage(language: string | null | undefined): string | null {
  const canonical = normalizeOptionalLanguageTag(language);
  if (!canonical) return null;
  const base = toBaseLanguageCode(canonical);
  return READER_LANGUAGE_BASES.has(base) ? base : null;
}

/** Kokoro voices for English, Arabic, or French. Unprefixed voices stay. */
export function keepReaderKokoroVoices(voices: readonly string[]): string[] {
  return voices.filter((voice) => {
    const languages = getKokoroVoiceLanguages(voice);
    if (languages.length === 0) return true;
    return languages.every((language) => READER_LANGUAGE_BASES.has(toBaseLanguageCode(language)));
  });
}
