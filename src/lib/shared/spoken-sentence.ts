import { sentenceSpans, type SentenceSpan } from '@openreader/tts/sentences';
import type { TTSSentenceAlignment } from '@openreader/tts/types';

/** A gap after the last word still belongs to it; a playhead further off is about to move here. */
const TRAILING_GAP_SEC = 1;

export type SpokenPosition = {
  alignment: TTSSentenceAlignment | undefined;
  wordIndex: number | null;
  /** The playhead, measured from the segment's start. */
  elapsedSec: number;
  durationSec: number;
};

/** Where in the segment's text the voice is: its word when timed, else its share of the time. */
function spokenOffset(text: string, { alignment, wordIndex, elapsedSec, durationSec }: SpokenPosition): number {
  const words = alignment?.words ?? [];
  const word = wordIndex === null ? undefined : words[wordIndex];
  if (word?.charStart !== undefined) return word.charStart;
  if (!(elapsedSec >= 0) || elapsedSec > durationSec + TRAILING_GAP_SEC) return 0;
  if (words.length > 0) return words.findLast((entry) => entry.startSec <= elapsedSec && entry.charStart !== undefined)?.charStart ?? 0;
  return durationSec > 0 ? text.length * Math.min(1, elapsedSec / durationSec) : 0;
}

/**
 * The one sentence being spoken. A segment is generated as a single recording
 * and often holds several short sentences; the reader highlights only this one.
 */
export function spokenSentence(text: string, spans: readonly SentenceSpan[], position: SpokenPosition): SentenceSpan | null {
  if (spans.length <= 1) return spans[0] ?? null;
  const offset = spokenOffset(text, position);
  return spans.findLast((span) => span.start <= offset) ?? spans[0];
}

/** A sentence chosen inside a segment, to be spoken once its recording is ready. */
export type SentenceCue = { ordinal: number; start: number; length: number };

/** How far into its recording a chosen sentence starts: its first word when timed, else its share of the time. */
export function sentenceOffsetSec(
  cue: Pick<SentenceCue, 'start' | 'length'>,
  recording: { durationMs: number; alignment: TTSSentenceAlignment | null },
): number {
  if (cue.start <= 0 || cue.length <= 0) return 0;
  const lastSec = Math.max(0, recording.durationMs - 1) / 1000;
  const word = recording.alignment?.words.find((entry) => entry.charStart !== undefined && entry.charStart >= cue.start);
  // Half a character in, so the same share reads back as this sentence and not the one before.
  return Math.min(lastSec, word ? word.startSec : recording.durationMs / 1000 * (cue.start + 0.5) / cue.length);
}

export { sentenceSpans, type SentenceSpan };
