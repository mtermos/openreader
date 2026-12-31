'use client';

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useSplitReading, type SplitSurface } from '@/contexts/SplitReadingContext';
import { useTTS } from '@/contexts/TTSContext';
import { useLatestRef } from '@/hooks/useLatestRef';
import { paintRangeHighlights } from '@/lib/client/highlight-range-painter';
import { displayOffset } from '@/lib/client/reader/bookmarks';
import { caretAtPoint } from '@/lib/client/reader/segment-hit';
import { rangesForHighlightInUnit, type AnnotationUnitMap } from '@/lib/client/reader/selection-range';
import type { TapSeekPoint, TapSeekTarget } from '@/lib/client/reader/tap-to-seek';
import type { SplitPart } from '@/lib/shared/split-reading';

/** The highlight name the book's side of a matched pair is painted under. */
export const SPLIT_HIGHLIGHT = 'openreader-split-pair';
const SPLIT_DECLARATIONS = 'background-color: color-mix(in srgb, var(--accent, #ef4444) 24%, transparent);';

/** One segment as it is rendered now: its displayed characters and where each one is. */
export type SplitUnit = AnnotationUnitMap extends Map<number, infer Unit> ? Unit : never;

/**
 * A renderer's half of the split reading view. The renderer says where a
 * segment is on screen, where the reader is, and how to go somewhere; this
 * paints the lit sentences and reports the one under the pointer.
 */
export function useSplitSurface({ unitFor, place, show }: {
  unitFor: (ordinal: number) => SplitUnit | null;
} & Pick<SplitSurface, 'place' | 'show'>) {
  const { bridge } = useSplitReading();
  const { playbackSegments } = useTTS();
  const texts = useMemo(() => new Map(playbackSegments.map((segment) => [segment.ordinal, segment.text])), [playbackSegments]);
  const state = useLatestRef({ unitFor, place, show, texts });
  const litRef = useRef<readonly SplitPart[]>([]);
  const paintedRef = useRef(new Set<Document>());

  /** Renderers call this after replacing the text nodes the paint sits on. */
  const repaint = useCallback(() => {
    if (litRef.current.length === 0 && paintedRef.current.size === 0) return;
    const byDocument = new Map<Document, Range[]>();
    for (const part of litRef.current) {
      const unit = state.current.unitFor(part.ordinal);
      const text = state.current.texts.get(part.ordinal);
      if (!unit || text === undefined) continue;
      for (const range of rangesForHighlightInUnit(new Map([[part.ordinal, unit]]), {
        start: part.ordinal,
        end: part.ordinal,
        startOffset: displayOffset(text, unit.text, part.start, false) ?? 0,
        endOffset: displayOffset(text, unit.text, part.end, true) ?? unit.text.length,
      })) {
        const doc = range.startContainer.ownerDocument!;
        byDocument.set(doc, [...(byDocument.get(doc) ?? []), range]);
      }
    }
    for (const doc of paintedRef.current) {
      if (!byDocument.has(doc) && doc.defaultView) paintRangeHighlights(doc, SPLIT_HIGHLIGHT, [], SPLIT_DECLARATIONS, 1);
    }
    for (const [doc, ranges] of byDocument) paintRangeHighlights(doc, SPLIT_HIGHLIGHT, ranges, SPLIT_DECLARATIONS, 1);
    paintedRef.current = new Set(byDocument.keys());
  }, [state]);

  useEffect(() => {
    const detach = bridge.attachSurface({
      place: () => state.current.place(),
      show: (line) => state.current.show(line),
      light: (parts) => {
        litRef.current = parts;
        repaint();
      },
    });
    return () => {
      detach();
      litRef.current = [];
      repaint();
    };
  }, [bridge, repaint, state]);

  const onPoint = useCallback((hit: TapSeekTarget | null, point: TapSeekPoint | null) => {
    if (!bridge.pane) return;
    const doc = hit?.range?.startContainer.ownerDocument;
    if (!hit || !point || !doc) {
      bridge.pane.bookPointed(hit ? { ordinal: hit.ordinal, offset: null } : null);
      return;
    }
    const caret = caretAtPoint(doc, point.clientX, point.clientY);
    const unit = state.current.unitFor(hit.ordinal);
    const text = state.current.texts.get(hit.ordinal);
    const at = unit?.characters.findLastIndex((position) => position?.node === caret?.node && position!.offset <= caret!.offset) ?? -1;
    bridge.pane.bookPointed({
      ordinal: hit.ordinal,
      offset: unit && text !== undefined && at >= 0 ? displayOffset(unit.text, text, at, false) : null,
    });
  }, [bridge, state]);
  const moved = useCallback(() => bridge.pane?.bookMoved(), [bridge]);
  const led = useCallback(() => bridge.pane?.bookLed(), [bridge]);

  return useMemo(() => ({ repaint, onPoint, moved, led }), [led, moved, onPoint, repaint]);
}
