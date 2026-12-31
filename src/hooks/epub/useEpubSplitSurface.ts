'use client';

import { useEffect, useMemo, type RefObject } from 'react';
import type { Rendition } from 'epubjs';
import type { EpubDocumentState } from '@/app/(app)/epub/[id]/useEpubDocument';
import { useTTS } from '@/contexts/TTSContext';
import { useSplitSurface } from '@/hooks/useSplitSurface';
import {
  resolveVisibleSegmentRange,
  type EpubRenderedTextMap,
} from '@/lib/client/epub/epub-rendered-text-maps';
import { indexEpubSegmentSpans } from '@/lib/client/epub/epub-segment-hit';

/** Any line of the sentence is on the page. One that began on the page before still is. */
function showsWithin(range: Range, page: DOMRect): boolean {
  const frame = range.startContainer.ownerDocument?.defaultView?.frameElement?.getBoundingClientRect();
  const x = frame?.left ?? 0;
  const y = frame?.top ?? 0;
  return Array.from(range.getClientRects()).some((rect) => rect.width > 0
    && rect.right + x > page.left + 1 && rect.left + x < page.right - 1
    && rect.bottom + y > page.top + 1 && rect.top + y < page.bottom - 1);
}

/** The EPUB half of the split reading view, read from the committed text maps. Returns its pointer report. */
export function useEpubSplitSurface({ rendition, renderedTextMapsRef, renderedTextRevision, handleLocationChanged }: {
  rendition: Rendition | undefined;
  renderedTextMapsRef: RefObject<EpubRenderedTextMap[]>;
  renderedTextRevision: number;
  handleLocationChanged: EpubDocumentState['handleLocationChanged'];
}) {
  const { playbackSegments } = useTTS();
  const segments = useMemo(() => new Map(playbackSegments.map((segment) => [segment.ordinal, segment])), [playbackSegments]);
  const spansBySpine = useMemo(() => indexEpubSegmentSpans(playbackSegments), [playbackSegments]);
  const { moved, onPoint, repaint } = useSplitSurface({
    unitFor: (ordinal) => {
      const segment = segments.get(ordinal);
      const resolved = resolveVisibleSegmentRange(renderedTextMapsRef.current, segment);
      if (!segment || !resolved) return null;
      const { map, startOffset, endOffset } = resolved;
      return {
        candidate: { ordinal, text: segment.text },
        text: map.text.slice(startOffset, endOffset),
        characters: map.chars.slice(startOffset, endOffset),
        unavailable: false,
      };
    },
    place: () => {
      const container = (rendition as unknown as { manager?: { container?: HTMLElement } } | undefined)?.manager?.container;
      if (!container) return null;
      const page = container.getBoundingClientRect();
      const shown = renderedTextMapsRef.current
        .flatMap((map) => spansBySpine.get(map.spineIndex) ?? [])
        .filter(({ ordinal }) => {
          const range = resolveVisibleSegmentRange(renderedTextMapsRef.current, segments.get(ordinal))?.range;
          return range ? showsWithin(range, page) : false;
        })
        .map(({ ordinal }) => ordinal);
      return shown.length > 0 ? { first: Math.min(...shown), last: Math.max(...shown), line: null } : null;
    },
    show: ({ ordinal }) => {
      const locator = segments.get(ordinal)?.ownerLocator;
      if (locator) handleLocationChanged(locator, 'manual');
    },
  });

  // The text maps are committed after the page has moved, so this is also when its place is known.
  useEffect(() => {
    repaint();
    moved();
  }, [moved, renderedTextRevision, repaint]);
  useEffect(() => {
    if (!rendition) return;
    rendition.on('relocated', moved);
    return () => rendition.off('relocated', moved);
  }, [moved, rendition]);
  return onPoint;
}
