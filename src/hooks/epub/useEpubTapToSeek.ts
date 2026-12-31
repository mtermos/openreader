'use client';

import { useEffect, useMemo, type RefObject } from 'react';
import type { Contents, Rendition } from 'epubjs';
import { useTTS } from '@/contexts/TTSContext';
import { useLatestRef } from '@/hooks/useLatestRef';
import type { EpubRenderedTextMap } from '@/lib/client/epub/epub-rendered-text-maps';
import { indexEpubSegmentSpans, resolveEpubPointHit } from '@/lib/client/epub/epub-segment-hit';
import { bindTapToSeek, type TapToSeekOptions } from '@/lib/client/reader/tap-to-seek';
import { epubFrameOffset } from '@/lib/client/epub/epub-frame-offset';
import { useReaderHighlights } from '@/components/reader/ReaderHighlights';

/**
 * Tap a sentence in a rendered EPUB section to play from it. Each section
 * iframe document is bound as it is rendered; hit testing reads the same
 * committed rendered text maps the sentence highlight paints from. It runs in
 * the viewer, under the provider that shows the buttons for a hovered sentence.
 */
export function useEpubTapToSeek({
  rendition,
  renderedTextMapsRef,
  onPoint,
}: {
  rendition: Rendition | undefined;
  renderedTextMapsRef: RefObject<EpubRenderedTextMap[]>;
  onPoint: NonNullable<TapToSeekOptions['onPoint']>;
}) {
  const { playbackSegments, skipToOrdinal } = useTTS();
  const { onSentenceRest } = useReaderHighlights();
  const spansBySpine = useMemo(() => indexEpubSegmentSpans(playbackSegments), [playbackSegments]);
  const stateRef = useLatestRef({ spansBySpine, skipToOrdinal });

  useEffect(() => {
    if (!rendition) return;
    const unbinders = new Map<Document, () => void>();
    const bind = (contents: Contents) => {
      const doc = contents?.document;
      if (!doc || unbinders.has(doc)) return;
      // Sections unload as the reader pages; drop documents whose iframe is gone.
      unbinders.forEach((unbind, bound) => {
        if (bound.defaultView) return;
        unbind();
        unbinders.delete(bound);
      });
      unbinders.set(doc, bindTapToSeek(doc, {
        resolve: (point) => resolveEpubPointHit(
          renderedTextMapsRef.current,
          stateRef.current.spansBySpine,
          doc,
          point,
        ),
        seek: (ordinal, offset) => {
          stateRef.current.skipToOrdinal(ordinal, offset);
        },
        onRest: onSentenceRest,
        onPoint,
        offset: () => epubFrameOffset(doc),
      }));
    };
    const current = rendition.getContents() as unknown as Contents | Contents[];
    (Array.isArray(current) ? current : [current]).forEach(bind);
    rendition.hooks.content.register(bind);
    return () => {
      rendition.hooks.content.deregister(bind);
      unbinders.forEach((unbind) => unbind());
      unbinders.clear();
    };
  }, [onPoint, onSentenceRest, rendition, renderedTextMapsRef, stateRef]);
}
