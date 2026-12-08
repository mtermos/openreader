type CachedSegment = {
  startMs: number;
  endMs: number;
  generated: boolean;
  durationSource: 'estimated' | 'exact';
};

/**
 * How much already-generated narration is still ahead of the cursor.
 * Estimated slots are not audio yet, so they do not count.
 * Returns null when the timeline has no exact audio.
 */
export function cachedListeningRemainingMs(segments: readonly CachedSegment[], positionMs: number): number | null {
  if (!Number.isFinite(positionMs)) return null;
  const position = Math.max(0, positionMs);
  let remaining = 0;
  let exact = false;
  for (const segment of segments) {
    if (!segment.generated || segment.durationSource !== 'exact' || !(segment.endMs > segment.startMs)) continue;
    exact = true;
    const start = Math.max(segment.startMs, position);
    if (segment.endMs > start) remaining += segment.endMs - start;
  }
  return exact ? Math.round(remaining) : null;
}

/** A short library label, or null when there is no cached audio left to hear. */
export function formatListeningRemaining(ms: number | null | undefined): string | null {
  if (ms == null || !Number.isFinite(ms) || ms <= 0) return null;
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return '<1 min left';
  if (minutes < 60) return `${minutes} min left`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return rest === 0 ? `${hours} h left` : `${hours} h ${rest} min left`;
}
