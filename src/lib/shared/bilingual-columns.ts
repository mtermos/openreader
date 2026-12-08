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
};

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
