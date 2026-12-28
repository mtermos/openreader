/**
 * Paragraphs of a playback plan, the unit translated copies line up on.
 *
 * A paragraph is a run of consecutive plan segments read from one source
 * block: one Markdown or text block (its HTML location), or one PDF block
 * (page and block ID). An EPUB plan does not record where its blocks end, so
 * there every segment is a paragraph of its own. A translated copy is written
 * one block per paragraph of its source plan, in order, so paragraph N of the
 * source and paragraph N of each copy are the same passage.
 */
import type { TTSSegmentLocator } from './types';

export type ParagraphSegment = {
  ordinal: number;
  locator: TTSSegmentLocator | null | undefined;
};

/** The source block a segment was read from, or null when the plan does not say. */
export function paragraphKey(locator: TTSSegmentLocator | null | undefined): string | null {
  if (!locator) return null;
  if (locator.readerType === 'html' && locator.location) return `html:${locator.location}`;
  if (locator.readerType === 'pdf' && locator.blockId) return `pdf:${locator.page ?? 0}:${locator.blockId}`;
  return null;
}

/** Each paragraph's segments, in plan order. */
export function planParagraphs<T extends ParagraphSegment>(segments: readonly T[]): T[][] {
  const ordered = [...segments].sort((a, b) => a.ordinal - b.ordinal);
  const paragraphs: T[][] = [];
  let previousKey: string | null = null;
  for (const segment of ordered) {
    const key = paragraphKey(segment.locator);
    const current = paragraphs.at(-1);
    if (current && key !== null && key === previousKey) current.push(segment);
    else paragraphs.push([segment]);
    previousKey = key;
  }
  return paragraphs;
}

/** The paragraph holding this ordinal, counted from zero; -1 when the plan has no such segment. */
export function paragraphIndexAt(segments: readonly ParagraphSegment[], ordinal: number): number {
  return planParagraphs(segments).findIndex((paragraph) => paragraph.some((segment) => segment.ordinal === ordinal));
}

/**
 * The first segment of a paragraph. An index past the end lands on the last
 * paragraph, so a copy with fewer paragraphs still opens near the same place.
 */
export function paragraphStart<T extends ParagraphSegment>(segments: readonly T[], index: number): T | null {
  const paragraphs = planParagraphs(segments);
  if (paragraphs.length === 0 || !Number.isInteger(index) || index < 0) return null;
  return paragraphs[Math.min(index, paragraphs.length - 1)][0];
}
