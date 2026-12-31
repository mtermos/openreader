import { useMemo } from 'react';
import { sentenceSpans, spokenSentence, type SentenceCue, type SentenceSpan, type SpokenPosition } from '@/lib/shared/spoken-sentence';
import type { TtsPlaybackSeekLayout } from '@/lib/client/api/tts';

/**
 * The one sentence of the segment being spoken, or about to be: a sentence the
 * reader chose, until the voice gets there. Returns the same span object until
 * the voice reaches another sentence.
 */
export function useSpokenSentence({ text, ordinal, layout, timeSec, alignment, wordIndex, cue }: {
  text: string;
  ordinal: number | null;
  layout: TtsPlaybackSeekLayout | null;
  timeSec: number;
  cue: SentenceCue | null;
} & Pick<SpokenPosition, 'alignment' | 'wordIndex'>): SentenceSpan | null {
  const spans = useMemo(() => sentenceSpans(text), [text]);
  const slot = useMemo(() => layout?.segments.find((segment) => segment.ordinal === ordinal), [layout, ordinal]);
  if (cue) return spans.findLast((span) => span.start <= cue.start) ?? spans[0] ?? null;
  return spokenSentence(text, spans, {
    alignment,
    wordIndex,
    elapsedSec: timeSec - (slot?.startMs ?? 0) / 1000,
    durationSec: (slot?.durationMs ?? 0) / 1000,
  });
}
