import { isKokoroModel } from './kokoro';
import { KOKORO_LOCAL_VOICES, supertonicSpeaker, type TtsProviderType } from './provider-catalog';

export const DEFAULT_TTS_LANGUAGE = 'en';

export interface TextToken {
  text: string;
  start: number;
  end: number;
}

const KOKORO_LANGUAGE_BY_PREFIX: Readonly<Record<string, string>> = {
  af: 'en-US',
  am: 'en-US',
  bf: 'en-GB',
  bm: 'en-GB',
  ef: 'es',
  em: 'es',
  ff: 'fr',
  hf: 'hi',
  hm: 'hi',
  if: 'it',
  im: 'it',
  jf: 'ja',
  jm: 'ja',
  pf: 'pt-BR',
  pm: 'pt-BR',
  zf: 'zh-CN',
  zm: 'zh-CN',
};

export const KOKORO_SUPPORTED_LANGUAGES = [
  'en',
  'es',
  'fr',
  'hi',
  'it',
  'ja',
  'pt-BR',
  'zh-CN',
] as const;

export function normalizeLanguageTag(
  language: string | null | undefined,
  fallback = DEFAULT_TTS_LANGUAGE,
): string {
  const candidate = language?.trim();
  if (!candidate || candidate.toLowerCase() === 'auto') return fallback;

  try {
    return Intl.getCanonicalLocales(candidate)[0] ?? fallback;
  } catch {
    return fallback;
  }
}

export function normalizeOptionalLanguageTag(language: unknown): string | null {
  if (typeof language !== 'string') return null;
  const candidate = language.trim().split(/[,\s]+/u)[0];
  if (!candidate) return null;
  try {
    return Intl.getCanonicalLocales(candidate)[0] ?? null;
  } catch {
    return null;
  }
}

export function toBaseLanguageCode(language: string | null | undefined): string {
  const normalized = normalizeLanguageTag(language);
  try {
    return new Intl.Locale(normalized).language;
  } catch {
    return normalized.split('-')[0]?.toLowerCase() || DEFAULT_TTS_LANGUAGE;
  }
}

export function inferKokoroLanguageFromVoice(voice: string | null | undefined): string | null {
  const languages = new Set(getKokoroVoiceLanguages(voice));

  return languages.size === 1 ? [...languages][0] : null;
}

export function getKokoroVoiceLanguages(voice: string | null | undefined): string[] {
  if (!voice?.trim()) return [];
  return Array.from(new Set(
    voice
      .split('+')
      .map((part) => part.trim().replace(/\([^)]*\)/g, ''))
      .map((name) => KOKORO_LANGUAGE_BY_PREFIX[name.slice(0, 2).toLowerCase()])
      .filter((language): language is string => Boolean(language)),
  ));
}

export function keepKokoroVoicesInOneLanguage(
  voices: string[],
  preferredVoice?: string | null,
): string[] {
  const preferredLanguage = getKokoroVoiceLanguages(preferredVoice)[0]
    ?? voices.flatMap((voice) => getKokoroVoiceLanguages(voice))[0];
  if (!preferredLanguage) return voices;

  const preferredBaseLanguage = toBaseLanguageCode(preferredLanguage);
  return voices.filter((voice) => {
    const voiceLanguage = getKokoroVoiceLanguages(voice)[0];
    return !voiceLanguage || toBaseLanguageCode(voiceLanguage) === preferredBaseLanguage;
  });
}

export function resolveTtsLanguage(input: {
  configuredLanguage?: string | null;
  documentLanguage?: string | null;
  voice?: string | null;
}): string {
  const configured = input.configuredLanguage?.trim();
  if (configured && configured.toLowerCase() !== 'auto') {
    return normalizeLanguageTag(configured);
  }

  const documentLanguage = normalizeLanguageTag(input.documentLanguage);
  const voiceLanguage = inferKokoroLanguageFromVoice(input.voice);
  if (voiceLanguage) {
    // A French or Arabic book keeps its language under a voice of another
    // language: Supertonic speaks it, so the voice does not decide the language.
    const documentBase = documentLanguage ? toBaseLanguageCode(documentLanguage) : '';
    const bookDecides = (documentBase === 'fr' || documentBase === 'ar')
      && toBaseLanguageCode(voiceLanguage) !== documentBase;
    return bookDecides ? documentLanguage : voiceLanguage;
  }

  // Metadata must not change the cache identity of existing English documents.
  const documentBaseLanguage = documentLanguage ? toBaseLanguageCode(documentLanguage) : '';
  return documentBaseLanguage && documentBaseLanguage !== 'en' && documentBaseLanguage !== 'und'
    ? documentLanguage
    : DEFAULT_TTS_LANGUAGE;
}

export function getLanguageDisplayName(language: string): string {
  try {
    return new Intl.DisplayNames(['en'], { type: 'language' }).of(language) || language;
  } catch {
    return language;
  }
}

export type SupertonicLanguage = 'ar' | 'en' | 'fr';

/**
 * Kokoro speech that this install speaks with Supertonic 3 instead.
 * Local Kokoro has no Arabic voice and no French phonemizer. A Kokoro server
 * has no Arabic voice either. It still speaks French itself when the selected
 * voice is already French, such as `ff_siwis`. Any other voice speaks French
 * with Supertonic, so the reader does not have to change voices. A Supertonic
 * voice is always spoken by Supertonic, English included.
 */
export function kokoroSupertonicLanguage(input: {
  model?: string | null;
  providerType?: string | null;
  language?: string | null;
  voice?: string | null;
}): SupertonicLanguage | null {
  if (!isKokoroModel(input.model || '')) return null;
  const namesSupertonic = supertonicSpeaker(input.voice) !== null;
  const canonical = normalizeOptionalLanguageTag(input.language);
  if (!canonical) return namesSupertonic ? 'en' : null;
  const base = toBaseLanguageCode(canonical);
  if (base !== 'ar' && base !== 'fr') return namesSupertonic ? 'en' : null;
  if (input.providerType === 'kokoro-local') return base;
  if (base === 'ar') return 'ar';
  // A Kokoro server still speaks French when the selected voice is French.
  const voiceLanguage = inferKokoroLanguageFromVoice(input.voice);
  if (voiceLanguage && toBaseLanguageCode(voiceLanguage) === 'fr') return null;
  return 'fr';
}

/** Compare Kokoro voices with the document, independently of playback inference. */
export function getTtsLanguageCompatibilityWarnings(input: {
  model?: string | null;
  providerType?: TtsProviderType | null;
  voice?: string | null;
  configuredLanguage?: string | null;
  documentLanguage?: string | null;
}): string[] {
  if (!isKokoroModel(input.model || '')) return [];

  const configured = input.configuredLanguage?.trim();
  const documentLanguage = normalizeLanguageTag(
    configured && configured.toLowerCase() !== 'auto' ? configured : input.documentLanguage,
    '',
  );
  if (!documentLanguage) return [];
  const documentBaseLanguage = toBaseLanguageCode(documentLanguage);
  if (!documentBaseLanguage || documentBaseLanguage === 'und') return [];
  // Arabic has no Kokoro voice. Local Kokoro also has no French phonemizer.
  // Those books are spoken by Supertonic 3, so the Kokoro catalogue is not the limit.
  if (kokoroSupertonicLanguage({
    model: input.model,
    providerType: input.providerType,
    language: documentLanguage,
    voice: input.voice,
  })) return [];
  const localKokoro = input.providerType === 'kokoro-local';
  const supportedLanguages = localKokoro
    ? KOKORO_LOCAL_VOICES.flatMap(getKokoroVoiceLanguages)
    : KOKORO_SUPPORTED_LANGUAGES;
  const supportedBaseLanguages = new Set(supportedLanguages.map((language) => toBaseLanguageCode(language)));

  if (!supportedBaseLanguages.has(documentBaseLanguage)) {
    const catalog = localKokoro ? "Local Kokoro's voice catalog" : "Kokoro's built-in voice catalog";
    return [`${catalog} does not include ${getLanguageDisplayName(documentLanguage)}. Choose another model.`];
  }

  const voiceLanguages = getKokoroVoiceLanguages(input.voice);
  const voiceBaseLanguages = new Set(voiceLanguages.map((language) => toBaseLanguageCode(language)));
  const voiceLanguage = voiceBaseLanguages.size === 1 ? voiceLanguages[0] : undefined;
  if (voiceLanguage && toBaseLanguageCode(voiceLanguage) !== documentBaseLanguage) {
    return [
      `Selected Kokoro voice is ${getLanguageDisplayName(voiceLanguage)}, but the document is ${getLanguageDisplayName(documentLanguage)}. Select ${/^[AEIOU]/.test(getLanguageDisplayName(documentBaseLanguage)) ? 'an' : 'a'} ${getLanguageDisplayName(documentBaseLanguage)} voice.`,
    ];
  }

  return [];
}

export function normalizeUnicodeToken(text: string): string {
  return text
    .normalize('NFKC')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, '');
}

export function segmentSentences(text: string, language?: string | null): string[] {
  const normalizedLanguage = normalizeLanguageTag(language);
  try {
    return [...new Intl.Segmenter(normalizedLanguage, { granularity: 'sentence' }).segment(text)]
      .map(({ segment }) => segment.trim())
      .filter(Boolean);
  } catch {
    return text.split(/(?<=[.!?。！？؟।])\s*/u).map((segment) => segment.trim()).filter(Boolean);
  }
}

export function segmentWords(text: string, language?: string | null): TextToken[] {
  const normalizedLanguage = normalizeLanguageTag(language);
  try {
    return [...new Intl.Segmenter(normalizedLanguage, { granularity: 'word' }).segment(text)]
      .filter((segment) => segment.isWordLike)
      .map((segment) => ({
        text: segment.segment,
        start: segment.index,
        end: segment.index + segment.segment.length,
      }));
  } catch {
    const tokens: TextToken[] = [];
    const wordRegex = /\S+/gu;
    let match: RegExpExecArray | null;
    while ((match = wordRegex.exec(text)) !== null) {
      tokens.push({
        text: match[0],
        start: match.index,
        end: match.index + match[0].length,
      });
    }
    return tokens;
  }
}
