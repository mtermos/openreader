import { sentenceTranslationFor, type SentenceTranslation } from '@/lib/shared/sentence-translation';
import { TTS_VOICE_PREVIEW_TARGET_CHARS } from '@/lib/shared/tts-voice-preview';

export type ParagraphSentence = {
  ordinal: number;
  text: string;
  ownerSourceKey: string;
};

const BOUNDARY_SLACK_MS = 80;
const MAX_STEP_MS = 750;

/** The paragraph that contains this sentence. A block is one source key. */
export function paragraphSentences(segments: readonly ParagraphSentence[], ordinal: number): ParagraphSentence[] {
  const ordered = [...segments].sort((a, b) => a.ordinal - b.ordinal);
  const index = ordered.findIndex((segment) => segment.ordinal === ordinal);
  if (index < 0) return [];
  const key = ordered[index].ownerSourceKey;
  if (!key) return [ordered[index]];
  let start = index;
  let end = index;
  while (start > 0 && ordered[start - 1].ownerSourceKey === key) start -= 1;
  while (end + 1 < ordered.length && ordered[end + 1].ownerSourceKey === key) end += 1;
  return ordered.slice(start, end + 1);
}

function spokenText(sentences: readonly ParagraphSentence[]): string {
  return sentences.map((sentence) => sentence.text.replace(/\s+/gu, ' ').trim()).filter(Boolean).join(' ');
}

/**
 * The paragraph in one target language. A translation saved for the whole
 * selection wins. Otherwise every sentence in the paragraph needs its own.
 */
export function paragraphTranslationText(
  sentences: readonly ParagraphSentence[],
  translations: readonly SentenceTranslation[],
  documentId: string,
  target: string,
): string | null {
  if (sentences.length === 0) return null;
  const whole = sentenceTranslationFor(translations, documentId, target, spokenText(sentences));
  if (whole) return whole.translation;
  const parts: string[] = [];
  for (const sentence of sentences) {
    const saved = sentenceTranslationFor(translations, documentId, target, sentence.text);
    if (!saved) return null;
    parts.push(saved.translation);
  }
  const text = parts.join(' ').trim();
  return text || null;
}

/** Short pieces a voice preview can speak. The split prefers a word boundary. */
export function speakableChunks(text: string, limit = TTS_VOICE_PREVIEW_TARGET_CHARS): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  const chunks: string[] = [];
  let rest = normalized;
  while (rest.length > limit) {
    const cut = rest.slice(0, limit);
    const lastSpace = cut.lastIndexOf(' ');
    const take = lastSpace > limit * 0.6 ? lastSpace : limit;
    chunks.push(rest.slice(0, take).trim());
    rest = rest.slice(take).trim();
  }
  if (rest) chunks.push(rest);
  return chunks;
}

type TimedSentence = {
  ordinal: number;
  startMs: number;
  endMs: number;
  generated?: boolean;
  durationSource?: 'estimated' | 'exact';
};

/** The paragraph can be spoken from cached audio, then heard again from its start. */
export function paragraphCanReplay(slots: readonly TimedSentence[], sentences: readonly { ordinal: number }[]): boolean {
  return sentences.length > 0 && sentences.every((sentence) => {
    const slot = slots.find((item) => item.ordinal === sentence.ordinal);
    return Boolean(slot?.generated) && slot?.durationSource === 'exact' && slot.endMs > slot.startMs;
  });
}

/** A short forward step that reaches the end of this paragraph's last sentence. */
export function paragraphEndCrossed(
  slots: readonly TimedSentence[],
  lastOrdinal: number,
  previousMs: number,
  currentMs: number,
): boolean {
  if (!Number.isFinite(previousMs) || !Number.isFinite(currentMs)) return false;
  if (!(currentMs > previousMs) || currentMs - previousMs > MAX_STEP_MS) return false;
  const last = slots.find((slot) => slot.ordinal === lastOrdinal);
  if (!last || last.generated === false || last.durationSource === 'estimated' || !(last.endMs > last.startMs)) return false;
  return previousMs < last.endMs && currentMs >= last.endMs - BOUNDARY_SLACK_MS;
}

/** The clock is still inside this paragraph, including a seek back to its start. */
export function timeInsideParagraph(
  slots: readonly TimedSentence[],
  startOrdinal: number,
  endOrdinal: number,
  timeMs: number,
): boolean {
  const start = slots.find((slot) => slot.ordinal === startOrdinal);
  const end = slots.find((slot) => slot.ordinal === endOrdinal);
  if (!start || !end) return false;
  return timeMs >= start.startMs - BOUNDARY_SLACK_MS && timeMs <= end.endMs + BOUNDARY_SLACK_MS;
}
