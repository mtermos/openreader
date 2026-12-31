import { displayOffset, type ResolvedHighlight } from '@/lib/client/reader/bookmarks';
import type { SplitPair } from '@/lib/shared/split-reading';

/**
 * The pairs a saved highlight touches, by index. A highlight is stored on the
 * book's own characters, so its translation is marked by the sentence.
 */
export function markedPairs(
  pairs: readonly SplitPair[],
  highlights: readonly ResolvedHighlight[],
  textOf: (ordinal: number) => string | undefined,
): number[] {
  if (highlights.length === 0) return [];
  // Offsets count the characters the book displayed, which can differ from the spoken text.
  const spoken = (entry: ResolvedHighlight, ordinal: number, offset: number, end: boolean) => {
    const shown = entry.sourceTexts?.find((source) => source.ordinal === ordinal)?.text;
    const text = textOf(ordinal);
    if (shown === undefined || text === undefined) return offset;
    return displayOffset(shown, text, offset, end) ?? (end ? text.length : 0);
  };
  return pairs.flatMap((pair, index) => (pair.parts.some((part) => highlights.some((entry) => {
    if (part.ordinal < entry.start || part.ordinal > entry.end) return false;
    const from = part.ordinal === entry.start ? spoken(entry, part.ordinal, entry.startOffset ?? 0, false) : 0;
    const to = part.ordinal === entry.end && entry.endOffset !== undefined
      ? spoken(entry, part.ordinal, entry.endOffset, true) : Number.POSITIVE_INFINITY;
    return part.start < to && part.end > from;
  })) ? [index] : []));
}
