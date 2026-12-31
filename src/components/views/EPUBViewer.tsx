'use client';

import { useLatestRef } from '@/hooks/useLatestRef';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useCallback, useState } from 'react';
import type { Book, Contents, NavItem, Rendition } from 'epubjs';
import { useTTS, useTTSHighlight } from '@/contexts/TTSContext';
import { useEPUBTheme } from '@/hooks/epub/useEPUBTheme';
import { useEpubSavedHighlights } from '@/hooks/epub/useEpubSavedHighlights';
import { useEpubSplitSurface } from '@/hooks/epub/useEpubSplitSurface';
import { useEpubTapToSeek } from '@/hooks/epub/useEpubTapToSeek';
import { useReaderAppearance } from '@/contexts/ReaderAppearanceContext';
import { useEPUBResize } from '@/hooks/epub/useEPUBResize';
import type { EpubDocumentState } from '@/app/(app)/epub/[id]/useEpubDocument';
import { hardenEpubSection } from '@/lib/client/epub/epub-section-hardening';
import { unlockPageAudioOnGesture } from '@/lib/client/tts/page-audio';
import { relayEpubKeyDown } from '@/hooks/audio/usePlaybackKeyboardControls';
import { offerReaderLanguage, readerLanguageIsArabic, readerLanguageIsFrench } from '@/lib/shared/reader-languages';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import { interfaceText } from '@/lib/shared/interface-language';
import { attachArabicVowelMarks } from '@/hooks/useArabicVowelMarks';
import { attachCognates } from '@/lib/client/cognates';
import { attachFalseFriends } from '@/lib/client/false-friends';
import { attachGlossaryHover } from '@/lib/client/glossary-hover';
import { attachKnowledgeMarks } from '@/lib/client/knowledge-marks';
import { useConfig } from '@/contexts/ConfigContext';
import { entriesForBook } from '@/lib/shared/study-languages';
import { Button } from '@/components/ui';

interface EPUBViewerProps {
  className?: string;
  onReady?: () => void;
  onError?: (error: Error) => void;
  epubState: Pick<
    EpubDocumentState,
    | 'currDocData'
    | 'isPlaybackReady'
    | 'placementLifecycle'
    | 'renderedTextRevision'
    | 'renderedTextMapsRef'
    | 'handleLocationChanged'
    | 'bookRef'
    | 'renditionRef'
    | 'setToc'
    | 'setRendition'
    | 'refreshRenderedPlacement'
    | 'highlightSegment'
    | 'clearHighlights'
    | 'highlightWordIndex'
    | 'followSpokenWord'
    | 'clearWordHighlights'
  >;
}

function EpubRenditionHost({
  data,
  onError,
  onRendition,
  onToc,
}: {
  data: ArrayBuffer;
  onError?: (error: Error) => void;
  onRendition: (rendition: Rendition) => void;
  onToc: (toc: NavItem[]) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const { resolvedLanguage } = useTTS();
  const arabic = readerLanguageIsArabic(resolvedLanguage);
  const reportToc = useEffectEvent(onToc);
  const reportRendition = useEffectEvent(onRendition);
  const reportError = useEffectEvent((error: Error) => onError?.(error));

  useEffect(() => {
    let active = true;
    let book: Book | null = null;
    let rendition: Rendition | null = null;

    void import('epubjs')
      .then(async ({ default: createBook }) => {
        book = createBook(data);
        const [, navigation] = await Promise.all([book.opened, book.loaded.navigation]);
        if (!active || !hostRef.current || !book.isOpen) return;

        reportToc(navigation.toc);
        // Sections are stripped of script so the frame can allow scripts:
        // WebKit only dispatches the reader's listeners in a frame that does.
        book.spine.hooks.content.register(hardenEpubSection);
        rendition = book.renderTo(hostRef.current, {
          width: '100%',
          height: '100%',
          allowScriptedContent: true,
          ...(arabic ? { direction: 'rtl' as const } : {}),
        });
        rendition.hooks.content.register((contents: Contents) => { unlockPageAudioOnGesture(contents.document); });
        rendition.on('keydown', relayEpubKeyDown);
        reportRendition(rendition);
        // Deliberately do not call display here. The document controller waits
        // for the authoritative plan, resolves its stable locator to one CFI,
        // and owns the single startup display command.
      })
      .catch((error) => {
        if (!active) return;
        reportError(
          error instanceof Error ? error : new Error('Failed to render EPUB'),
        );
      });

    return () => {
      active = false;
      try {
        rendition?.destroy();
      } catch {
        // The book teardown below is the final ownership boundary.
      }
      try {
        book?.destroy();
      } catch {
        // Already closed renditions are safe to discard.
      }
    };
  }, [arabic, data]);

  return <div ref={hostRef} className="h-full w-full" />;
}

/**
 * Runs `attach` on every chapter document the rendition shows, and undoes it
 * when the rendition, the switch, or `revision` changes.
 */
function useEpubContentBinding(
  rendition: Rendition | undefined,
  active: boolean,
  attach: (root: HTMLElement) => () => void,
  revision: unknown = null,
) {
  const attachRef = useLatestRef(attach);
  useEffect(() => {
    if (!active || !rendition) return;
    const unbinders = new Map<Document, () => void>();
    const bind = (contents: Contents) => {
      const root = contents?.document?.body;
      const doc = contents?.document;
      if (!doc || !root || unbinders.has(doc)) return;
      unbinders.set(doc, attachRef.current(root));
    };
    const current = rendition.getContents() as unknown as Contents | Contents[];
    (Array.isArray(current) ? current : [current]).forEach(bind);
    rendition.hooks.content.register(bind);
    return () => {
      rendition.hooks.content.deregister(bind);
      unbinders.forEach((unbind) => unbind());
    };
  }, [rendition, active, revision, attachRef]);
}

export function EPUBViewer({ className = '', epubState, onReady, onError }: EPUBViewerProps) {
  const {
    currDocData,
    isPlaybackReady,
    placementLifecycle,
    renderedTextRevision,
    renderedTextMapsRef,
    handleLocationChanged,
    bookRef,
    renditionRef,
    setToc,
    setRendition,
    refreshRenderedPlacement,
    highlightSegment,
    clearHighlights,
    highlightWordIndex,
    clearWordHighlights,
    followSpokenWord,
  } = epubState;
  const {
    registerLocationChangeHandler,
    followingNarration,
    resolvedLanguage,
  } = useTTS();
  const {
    currentSegment,
    currentSentenceAlignment,
    currentWordIndex,
    spokenSentence,
  } = useTTSHighlight();
  const { presentation: { epubTheme, highlightWords: epubWordHighlightEnabled } } = useReaderAppearance();
  const [activeRendition, setActiveRendition] = useState<Rendition>();
  const [shownVowelParagraphs, setShownVowelParagraphs] = useState<ReadonlySet<HTMLElement>>(() => new Set());
  const [hoveredVowelParagraph, setHoveredVowelParagraph] = useState<HTMLElement | null>(null);
  const [vowelParagraphIds] = useState(() => new Set<string>());
  const vowelRevealRef = useLatestRef({ paragraphIds: vowelParagraphIds, paragraphs: shownVowelParagraphs });
  const { typography } = useReaderAppearance();
  useEPUBTheme(epubTheme, activeRendition, typography, () => {
    void refreshRenderedPlacement({ preservePlaybackCursor: true });
  }, readerLanguageIsArabic(resolvedLanguage) ? 'rtl' : 'ltr');
  useEpubSavedHighlights({ renderedTextMapsRef, renderedTextRevision });
  const splitPoint = useEpubSplitSurface({ rendition: activeRendition, renderedTextMapsRef, renderedTextRevision, handleLocationChanged });
  useEpubTapToSeek({ rendition: activeRendition, renderedTextMapsRef, onPoint: splitPoint });
  const containerRef = useRef<HTMLDivElement>(null);
  const { isResizing, setIsResizing, dimensions } = useEPUBResize(containerRef);

  const arabic = readerLanguageIsArabic(resolvedLanguage);
  useEpubContentBinding(activeRendition, arabic, (root) => (
    attachArabicVowelMarks(root, () => vowelRevealRef.current, setHoveredVowelParagraph)
  ), shownVowelParagraphs);
  const french = readerLanguageIsFrench(resolvedLanguage);
  const { studyLanguages, wordBank } = useConfig();
  const studiedWords = entriesForBook(wordBank, studyLanguages, resolvedLanguage);
  const glossaryRef = useLatestRef({ language: resolvedLanguage, entries: studiedWords });
  useEpubContentBinding(activeRendition, french, attachFalseFriends);
  const { language: interfaceLanguage } = useInterfaceLanguage();
  const cognateBooks = french || offerReaderLanguage(resolvedLanguage) === 'en';
  const cognateLabel = interfaceText(interfaceLanguage, 'sameSense');
  useEpubContentBinding(activeRendition, cognateBooks, (root) => attachCognates(root, cognateLabel), cognateLabel);
  useEpubContentBinding(activeRendition, true, (root) => attachGlossaryHover(root, () => glossaryRef.current));
  // The entry list is a new array on every render; its content decides when marks repaint.
  const knowledgeKey = `${resolvedLanguage}:${studiedWords.map((entry) => `${entry.id}:${entry.knowledge}`).join('|')}`;
  useEpubContentBinding(activeRendition, true, (root) => (
    attachKnowledgeMarks(root, glossaryRef.current.entries, glossaryRef.current.language)
  ), knowledgeKey);
  const vowelParagraph = hoveredVowelParagraph?.isConnected ? hoveredVowelParagraph : null;

  const handleRendition = useCallback((rendition: Rendition) => {
    setActiveRendition(rendition);
    setRendition(rendition);
  }, [setRendition]);

  const checkResize = useCallback(() => {
    if (isResizing && dimensions && bookRef.current?.isOpen && renditionRef.current) {
      void refreshRenderedPlacement({ preservePlaybackCursor: true });
      setIsResizing(false);

      return true;
    } else {
      return false;
    }
  }, [isResizing, setIsResizing, dimensions, bookRef, renditionRef, refreshRenderedPlacement]);

  // Re-extract rendered text after a responsive reflow without changing the
  // canonical playback cursor or disabling active audio.
  useEffect(() => {
    if (checkResize()) return;
  }, [checkResize]);

  // Register the location change handler
  useEffect(() => {
    registerLocationChangeHandler(handleLocationChanged);
    return () => {
      registerLocationChangeHandler(null);
    };
  }, [
    registerLocationChangeHandler,
    handleLocationChanged,
  ]);

  // Handle highlighting
  useLayoutEffect(() => {
    if (!isPlaybackReady) return;
    if (currentSegment) {
      if (!highlightSegment(currentSegment, spokenSentence) && followingNarration) {
        onError?.(new Error('The selected worker-plan segment did not map to the rendered EPUB.'));
        return;
      }
    } else {
      clearHighlights();
    }
    onReady?.();
  }, [
    currentSegment,
    spokenSentence,
    followingNarration,
    renderedTextRevision,
    highlightSegment,
    clearHighlights,
    isPlaybackReady,
    onError,
    onReady,
  ]);

  useEffect(() => {
    if (placementLifecycle.error) onError?.(placementLifecycle.error);
  }, [onError, placementLifecycle.error]);

  // Word-level highlight layered on top of the block highlight. A layout effect
  // so a sentence change commits both layers before the browser paints.
  useLayoutEffect(() => {
    if (!epubWordHighlightEnabled) {
      clearWordHighlights();
      return;
    }

    if (currentWordIndex === null || currentWordIndex === undefined || currentWordIndex < 0) {
      clearWordHighlights();
      return;
    }

    if (!currentSentenceAlignment) {
      clearWordHighlights();
      return;
    }

    highlightWordIndex(
      currentSentenceAlignment,
      currentWordIndex,
      currentSegment
    );
  }, [
    currentWordIndex,
    currentSegment,
    currentSentenceAlignment,
    epubWordHighlightEnabled,
    renderedTextRevision,
    clearWordHighlights,
    highlightWordIndex
  ]);

  // A sentence that runs onto the next page turns it on the first word spoken
  // there, using word timings when the segment has them.
  useEffect(() => {
    if (!isPlaybackReady || !followingNarration) return;
    followSpokenWord(currentSegment, currentSentenceAlignment, currentWordIndex);
  }, [
    currentSegment,
    currentSentenceAlignment,
    currentWordIndex,
    followingNarration,
    followSpokenWord,
    isPlaybackReady,
    renderedTextRevision,
  ]);

  if (!currDocData) return null;

  return (
    <div
      className={`h-full flex flex-col relative z-0 ${className}`}
      data-placement-status={placementLifecycle.status}
      ref={containerRef}
    >
      {arabic ? (
        <div className="flex justify-end px-3 py-1" data-openreader-ui="">
          <Button
            size="xs"
            variant="ghost"
            disabled={vowelParagraph === null}
            aria-pressed={vowelParagraph !== null && shownVowelParagraphs.has(vowelParagraph)}
            onClick={() => {
              if (!vowelParagraph) return;
              setShownVowelParagraphs((current) => {
                const next = new Set(current);
                if (next.has(vowelParagraph)) next.delete(vowelParagraph);
                else next.add(vowelParagraph);
                return next;
              });
            }}
          >
            {vowelParagraph !== null && shownVowelParagraphs.has(vowelParagraph) ? 'Hide marks' : 'Show marks'}
          </Button>
        </div>
      ) : null}
      <div className="flex-1 min-h-0">
        <EpubRenditionHost
          data={currDocData}
          onError={onError}
          onRendition={handleRendition}
          onToc={setToc}
        />
      </div>
    </div>
  );
}
