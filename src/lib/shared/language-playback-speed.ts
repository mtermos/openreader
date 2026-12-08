import { offerReaderLanguage, READER_LANGUAGES } from '@/lib/shared/reader-languages';
import { knowledgeForWord, type WordBankEntry } from '@/lib/shared/word-bank';

export const MIN_PLAYBACK_SPEED = 0.5;
export const MAX_PLAYBACK_SPEED = 3;

export type PlaybackLanguage = 'en' | 'fr' | 'ar';
export type LanguagePlaybackSpeeds = Partial<Record<PlaybackLanguage, number>>;

export function clampPlaybackSpeed(speed: number): number {
  if (!Number.isFinite(speed)) return 1;
  const stepped = Math.round(speed * 10) / 10;
  return Math.min(MAX_PLAYBACK_SPEED, Math.max(MIN_PLAYBACK_SPEED, stepped));
}

function playbackLanguage(language: string | null | undefined): PlaybackLanguage | null {
  const base = offerReaderLanguage(language);
  return base === 'en' || base === 'fr' || base === 'ar' ? base : null;
}

export function playbackLanguageLabel(language: string | null | undefined): string | null {
  const base = playbackLanguage(language);
  return READER_LANGUAGES.find((entry) => entry.value === base)?.label ?? null;
}

/**
 * Unsaved words play at three quarters of the language speed once this
 * language has a word bank. Saved words, and a language with no bank, keep
 * the language speed. The saved preference is not changed.
 */
export function spokenWordRate(
  languageSpeed: number,
  entries: readonly WordBankEntry[],
  language: string | null | undefined,
  word: string | null,
): number {
  const speed = clampPlaybackSpeed(languageSpeed);
  const source = offerReaderLanguage(language);
  if (!source || !word || !entries.some((entry) => entry.sourceLanguage === source)) return speed;
  const token = word.match(/[\p{L}\p{M}]+/u)?.[0];
  if (!token || knowledgeForWord(entries, token, source)) return speed;
  return clampPlaybackSpeed(speed * 0.75);
}

/** The speed for the language being spoken. An unset language keeps the shared speed. */
export function playbackLanguageSpeed(
  speeds: LanguagePlaybackSpeeds,
  language: string | null | undefined,
  fallback: number,
): number {
  const base = playbackLanguage(language);
  const chosen = base ? speeds[base] : undefined;
  return clampPlaybackSpeed(chosen ?? fallback);
}

/** Remembers one language without changing the others. Null when the language is not offered. */
export function rememberLanguageSpeed(
  speeds: LanguagePlaybackSpeeds,
  language: string | null | undefined,
  speed: number,
): LanguagePlaybackSpeeds | null {
  const base = playbackLanguage(language);
  if (!base) return null;
  return { ...speeds, [base]: clampPlaybackSpeed(speed) };
}

export function normalizeLanguagePlaybackSpeeds(value: unknown): LanguagePlaybackSpeeds {
  if (!value || typeof value !== 'object') return {};
  const record = value as Record<string, unknown>;
  const speeds: LanguagePlaybackSpeeds = {};
  for (const language of READER_LANGUAGES) {
    const speed = record[language.value];
    if (typeof speed === 'number' && Number.isFinite(speed)) speeds[language.value] = clampPlaybackSpeed(speed);
  }
  return speeds;
}
