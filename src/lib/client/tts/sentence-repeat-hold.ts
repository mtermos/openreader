export type RepeatHoldSegment = {
  ordinal: number;
  startMs: number;
  endMs: number;
  generated?: boolean;
  durationSource?: 'estimated' | 'exact';
};

const MIN_HOLD_MS = 1_000;
const MAX_HOLD_MS = 12_000;
const MAX_STEP_MS = 750;
const BOUNDARY_SLACK_MS = 80;

function spoken(segment: RepeatHoldSegment): boolean {
  if (!(segment.endMs > segment.startMs)) return false;
  if (segment.generated === false || segment.durationSource === 'estimated') return false;
  return true;
}

/**
 * A forward step that reaches the end of a spoken sentence.
 * A seek jumps farther than one playback step and does not hold.
 * The last sentence does not hold; playback is already finished.
 * The returned wait matches the sentence, between one and twelve seconds.
 */
export function sentenceRepeatHold(
  segments: readonly RepeatHoldSegment[],
  previousMs: number,
  currentMs: number,
  heldOrdinal: number | null,
): { ordinal: number; holdMs: number } | null {
  if (!Number.isFinite(previousMs) || !Number.isFinite(currentMs)) return null;
  if (!(currentMs > previousMs) || currentMs - previousMs > MAX_STEP_MS) return null;
  let crossed: RepeatHoldSegment | null = null;
  for (const segment of segments) {
    if (!spoken(segment) || segment.ordinal === heldOrdinal) continue;
    if (previousMs < segment.endMs && currentMs >= segment.endMs - BOUNDARY_SLACK_MS) {
      if (!crossed || segment.endMs > crossed.endMs) crossed = segment;
    }
  }
  if (!crossed) return null;
  const later = segments.some((segment) => spoken(segment)
    && segment.ordinal !== crossed.ordinal
    && segment.startMs >= crossed.endMs - 1);
  if (!later) return null;
  const duration = crossed.endMs - crossed.startMs;
  return {
    ordinal: crossed.ordinal,
    holdMs: Math.min(MAX_HOLD_MS, Math.max(MIN_HOLD_MS, Math.round(duration))),
  };
}
