import { sentenceTranslationFor, type SentenceTranslation } from '@/lib/shared/sentence-translation';

export type BilingualSentence = {
  ordinal: number;
  text: string;
};

export type SpokenSide = 'source' | 'target';

export type BilingualLine = {
  ordinal: number;
  source: string;
  translation: string | null;
  /** True when the translation came from the translator rather than a saved one. */
  suggested?: boolean;
};

/** At most this many sentences of a passage are sent to the translator. */
export const BILINGUAL_TRANSLATE_MAX_LINES = 12;

/** The paragraph in two columns. A translation saved per sentence stays on that sentence. */
export function bilingualLines(
  sentences: readonly BilingualSentence[],
  translations: readonly SentenceTranslation[],
  documentId: string,
  target: string,
): BilingualLine[] {
  const lines = sentences.map((sentence) => ({
    ordinal: sentence.ordinal,
    source: sentence.text,
    translation: sentenceTranslationFor(translations, documentId, target, sentence.text)?.translation ?? null,
  }));
  if (lines.some((line) => line.translation) || sentences.length === 0) return lines;
  const source = sentences.map((sentence) => sentence.text.replace(/\s+/gu, ' ').trim()).filter(Boolean).join(' ');
  const whole = sentenceTranslationFor(translations, documentId, target, source);
  if (!whole) return lines;
  return [{ ordinal: sentences[0].ordinal, source, translation: whole.translation }];
}

/** Highlight only the column that is speaking, on the sentence it is speaking. */
export function columnIsSpeaking(
  spokenSide: SpokenSide,
  column: SpokenSide,
  lineOrdinal: number,
  activeOrdinal: number | null,
): boolean {
  return spokenSide === column && activeOrdinal !== null && lineOrdinal === activeOrdinal;
}

/**
 * Lines without a saved translation take the translator's, when it has one.
 * A saved translation always wins.
 */
export function withSuggestedTranslations(
  lines: readonly BilingualLine[],
  suggestion: (source: string) => string | null,
): BilingualLine[] {
  return lines.map((line) => {
    if (line.translation) return line;
    const suggested = suggestion(line.source);
    return suggested ? { ...line, translation: suggested, suggested: true } : line;
  });
}

/** The sentences still to translate for a passage, bounded. */
export function linesToTranslate(lines: readonly BilingualLine[]): string[] {
  return [...new Set(lines.filter((line) => !line.translation).map((line) => line.source.trim()).filter(Boolean))]
    .slice(0, BILINGUAL_TRANSLATE_MAX_LINES);
}
