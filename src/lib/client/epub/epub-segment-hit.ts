'use client';

import {
  normalizeSegmentIdentityText,
  type CanonicalTtsSegment,
} from '@openreader/tts/segment-plan';
import { isStableEpubLocator } from '@/types/client';
import {
  createRangeFromMappedOffsets,
  type EpubRenderedTextMap,
} from '@/lib/client/epub/epub-rendered-text-maps';
import { sentenceSpans } from '@openreader/tts/sentences';
import { locateSentence } from '@/lib/client/reader/locate-sentence';
import { caretAtPoint, rangeContainsPoint } from '@/lib/client/reader/segment-hit';
import type { TapSeekTarget } from '@/lib/client/reader/tap-to-seek';

export type EpubSpineSpan = { ordinal: number; start: number; end: number; text: string };

/**
 * Spine-coordinate extents of every EPUB plan segment, keyed by spine index
 * and sorted by start. The extent rule matches `resolveVisibleSegmentRange`,
 * so a tap resolves to exactly the span the sentence highlight paints.
 */
export function indexEpubSegmentSpans(segments: readonly CanonicalTtsSegment[]): Map<number, EpubSpineSpan[]> {
  const index = new Map<number, EpubSpineSpan[]>();
  for (const segment of segments) {
    const locator = segment.ownerLocator;
    if (!isStableEpubLocator(locator)) continue;
    const start = Math.max(0, Math.floor(locator.charOffset));
    const end = start + Math.max(1, normalizeSegmentIdentityText(segment.text).length);
    const list = index.get(locator.spineIndex);
    const span = { ordinal: segment.ordinal, start, end, text: segment.text };
    if (list) list.push(span);
    else index.set(locator.spineIndex, [span]);
  }
  for (const list of index.values()) list.sort((a, b) => a.start - b.start);
  return index;
}

/** The segment whose extent contains a spine offset, if any. */
export function epubSpanAtOffset(spans: readonly EpubSpineSpan[], offset: number): EpubSpineSpan | null {
  let low = 0;
  let high = spans.length - 1;
  let found = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (spans[mid].start <= offset) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  const span = found >= 0 ? spans[found] : null;
  return span && offset < span.end ? span : null;
}

function charContainsPoint(map: EpubRenderedTextMap, index: number, x: number, y: number): boolean {
  const range = createRangeFromMappedOffsets(map, index, index + 1);
  return range !== null && rangeContainsPoint(range, x, y);
}

/**
 * Resolve a point in a rendered EPUB section document to the plan segment
 * under it, through the committed rendered text maps (DOM position -> spine
 * character offset -> segment).
 */
export function resolveEpubPointHit(
  maps: readonly EpubRenderedTextMap[],
  spansBySpine: ReadonlyMap<number, EpubSpineSpan[]>,
  doc: Document,
  point: { clientX: number; clientY: number },
): TapSeekTarget | null {
  const caret = caretAtPoint(doc, point.clientX, point.clientY);
  if (!caret) return null;
  for (const map of maps) {
    if (map.content.document !== doc) continue;
    let index = -1;
    for (let i = 0; i < map.chars.length; i += 1) {
      const position = map.chars[i];
      if (position.node === caret.node && position.offset >= caret.offset) {
        index = i;
        break;
      }
      if (position.node === caret.node) index = i;
    }
    if (index < 0) continue;
    // A caret snaps to the nearest character; only a point on the glyph (or
    // the one before it) is a tap on text.
    if (!charContainsPoint(map, index, point.clientX, point.clientY)) {
      if (index === 0 || !charContainsPoint(map, index - 1, point.clientX, point.clientY)) return null;
      index -= 1;
    }
    const spans = spansBySpine.get(map.spineIndex) ?? [];
    const span = epubSpanAtOffset(spans, index);
    if (!span) return null;
    const rendered = map.text.slice(span.start, span.end);
    const sentences = sentenceSpans(span.text).flatMap((sentence) => {
      const shown = locateSentence(span.text, sentence, rendered);
      return shown ? [{ sentence, shown }] : [];
    });
    const { sentence, shown } = sentences.findLast((entry) => entry.shown.start <= index - span.start) ?? sentences[0]
      ?? { sentence: { start: 0, end: span.text.length }, shown: { start: 0, end: span.end - span.start } };
    return {
      ordinal: span.ordinal,
      sentence: { start: sentence.start, end: sentence.end },
      range: createRangeFromMappedOffsets(map, span.start + shown.start, Math.min(map.chars.length, span.start + shown.end)),
    };
  }
  return null;
}
