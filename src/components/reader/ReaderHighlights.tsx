'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useTTS, useTTSHighlight } from '@/contexts/TTSContext';
import { useReaderAppearance } from '@/contexts/ReaderAppearanceContext';
import { useConfig } from '@/contexts/ConfigContext';
import { useDocumentBookmarks } from '@/hooks/useDocumentBookmarks';
import { useHighlightKeyboardControl } from '@/hooks/audio/usePlaybackKeyboardControls';
import { highlightCoverage, highlightText, translationRange, type ResolvedHighlight, type HighlightRange } from '@/lib/client/reader/bookmarks';
import type { Bounds } from '@/lib/client/place-beside';
import type { SentenceRest } from '@/lib/client/reader/tap-to-seek';
import { highlightBackground } from '@/lib/shared/reader-appearance';
import { Button } from '@/components/ui';
import { HighlighterIcon } from '@/components/icons/Icons';
import { PassageToolbar } from '@/components/reader/PassageToolbar';
import { TranslationPanel, translationTargets, type PassageToTranslate } from '@/components/reader/SentenceTranslation';
import { passageLanguage } from '@openreader/tts/quotation-languages';
import type { WordBankLanguage } from '@/lib/shared/word-bank';

/** A precise text selection resolved against the document plan. */
export type ReaderSelection = HighlightRange & {
  plan?: object;
  /** The selection's bounds in the top-level viewport. */
  rect: Bounds;
  clear: () => void;
};

/** Where a reader sends its selection. */
export type SelectionSink = {
  /** The settled selection, which places the Highlight button. */
  report: (selection: ReaderSelection | null) => void;
  /** Adds a reader of the live selection, for a key pressed before it settles. Returns the removal. */
  addSource: (read: () => ReaderSelection | null) => () => void;
};

type ReaderHighlightsValue = {
  /** Highlights placed in the current plan, in reading order. */
  highlights: readonly ResolvedHighlight[];
  /** CSS declarations for the saved highlight paint. */
  declarations: string;
  selectionSink: SelectionSink;
  /** The sentence the pointer rests on, which offers what a selection offers. */
  onSentenceRest: (rest: SentenceRest | null) => void;
  toggleCurrentSentence: () => void;
  currentHighlighted: boolean;
  canHighlightCurrent: boolean;
  unavailableIds: ReadonlySet<string>;
  reportUnavailable: (source: object, ids: Iterable<string>) => void;
};

const NO_HIGHLIGHTS: ReaderHighlightsValue = {
  highlights: [],
  declarations: '',
  selectionSink: { report: () => {}, addSource: () => () => {} },
  onSentenceRest: () => {},
  toggleCurrentSentence: () => {}, currentHighlighted: false, canHighlightCurrent: false,
  unavailableIds: new Set(), reportUnavailable: () => {},
};

const ReaderHighlightsContext = createContext<ReaderHighlightsValue>(NO_HIGHLIGHTS);

export function useReaderHighlights(): ReaderHighlightsValue {
  return useContext(ReaderHighlightsContext);
}

/** Long enough to cross from a sentence to its toolbar. */
const REST_GRACE_MS = 300;

/**
 * Saved highlights for one open document. Readers paint `highlights` and
 * report the text a selection covers or the pointer rests on; this owns the
 * toolbar over either, the translation it opens, and the H shortcut, which highlights the selection or, with
 * none, toggles the passage being read.
 */
export function ReaderHighlightsProvider({
  documentId,
  enabled,
  children,
}: {
  documentId: string;
  enabled: boolean;
  children: ReactNode;
}) {
  const { highlights, highlightRange, unhighlightRange } = useDocumentBookmarks(documentId);
  const { currentSentenceOrdinal, isPlaying, playbackSegments, resolvedLanguage, skipToOrdinal, togglePlay } = useTTS();
  const { spokenSentence } = useTTSHighlight();
  const { playbackShortcuts, studyLanguages } = useConfig();
  const appearance = useReaderAppearance().highlights;
  const declarations = `background-color: ${highlightBackground(appearance, 'mark')};`;
  const [selection, setSelection] = useState<ReaderSelection | null>(null);
  // The passage a translation is being written for, after the selection is gone.
  const [translating, setTranslating] = useState<PassageToTranslate | null>(null);
  const [rest, setRest] = useState<SentenceRest | null>(null);
  const restTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const keepRest = useCallback(() => clearTimeout(restTimer.current), []);
  const leaveRest = useCallback(() => {
    clearTimeout(restTimer.current);
    restTimer.current = setTimeout(() => setRest(null), REST_GRACE_MS);
  }, []);
  const onSentenceRest = useCallback((next: SentenceRest | null) => {
    if (!next) return leaveRest();
    keepRest();
    setRest(next);
  }, [keepRest, leaveRest]);
  useEffect(() => keepRest, [keepRest]);
  const unavailableSources = useRef(new Map<object, string[]>());
  const [unavailableIds, setUnavailableIds] = useState<ReadonlySet<string>>(new Set());
  const reportUnavailable = useCallback((source: object, ids: Iterable<string>) => {
    const next = Array.from(ids).sort();
    if ((unavailableSources.current.get(source) ?? []).join('\n') === next.join('\n')) return;
    if (next.length) unavailableSources.current.set(source, next);
    else unavailableSources.current.delete(source);
    setUnavailableIds(new Set(Array.from(unavailableSources.current.values()).flat()));
  }, []);

  const sourcesRef = useRef(new Set<() => ReaderSelection | null>());
  const selectionSink = useMemo<SelectionSink>(() => ({
    report: (next) => setSelection(next ? { ...next, plan: playbackSegments } : null),
    addSource: (read) => {
      sourcesRef.current.add(read);
      return () => sourcesRef.current.delete(read);
    },
  }), [playbackSegments]);
  // Fully covered selections offer removal; mixed selections offer both edits.
  const coveringOf = useCallback((target: HighlightRange) => highlightCoverage(playbackSegments, highlights, target), [playbackSegments, highlights]);
  const coverage = useMemo(() => selection ? coveringOf(selection) : { covered: false, overlaps: false }, [selection, coveringOf]);

  // A selection that can't be taken yet (a save in flight, or saved
  // highlights still loading) stays selected to try again.
  const apply = useCallback((target: ReaderSelection, remove: boolean) => {
    if (target.plan && target.plan !== playbackSegments) return;
    const accepted = (remove ? unhighlightRange : highlightRange)(target.start, target.end, target.startOffset, target.endOffset, target.sourceTexts);
    if (!accepted) return;
    target.clear();
    setSelection(null);
  }, [highlightRange, unhighlightRange, playbackSegments]);

  const currentPassage = useMemo<HighlightRange | null>(() => currentSentenceOrdinal === null ? null : {
    start: currentSentenceOrdinal, end: currentSentenceOrdinal,
    startOffset: spokenSentence?.start, endOffset: spokenSentence?.end,
  }, [currentSentenceOrdinal, spokenSentence]);
  const toggleCurrentSentence = useCallback(() => {
    if (!currentPassage) return;
    const { start, end, startOffset, endOffset } = currentPassage;
    (coveringOf(currentPassage).covered ? unhighlightRange : highlightRange)(start, end, startOffset, endOffset);
  }, [currentPassage, highlightRange, coveringOf, unhighlightRange]);

  // The live selection, not the settled one: H, or a press on the button, can
  // come before a drag has settled, and must take what is selected right now.
  const liveSelection = useCallback((): ReaderSelection | null => {
    for (const read of sourcesRef.current) {
      const live = read();
      if (live) return { ...live, plan: playbackSegments };
    }
    return null;
  }, [playbackSegments]);
  const onHighlightKey = useCallback(() => {
    const live = liveSelection();
    if (live) return apply(live, coveringOf(live).covered);
    toggleCurrentSentence();
  }, [apply, coveringOf, liveSelection, toggleCurrentSentence]);

  useHighlightKeyboardControl({
    enabled: enabled && playbackShortcuts,
    onHighlight: onHighlightKey,
  });

  const currentHighlighted = useMemo(() => currentPassage !== null && coveringOf(currentPassage).covered, [currentPassage, coveringOf]);
  const value = useMemo(
    () => (enabled ? { highlights, declarations, selectionSink, onSentenceRest, toggleCurrentSentence, currentHighlighted, canHighlightCurrent: currentSentenceOrdinal !== null, unavailableIds, reportUnavailable } : NO_HIGHLIGHTS),
    [declarations, enabled, highlights, selectionSink, onSentenceRest, toggleCurrentSentence, currentHighlighted, currentSentenceOrdinal, unavailableIds, reportUnavailable],
  );

  const readFrom = ({ start, startOffset }: HighlightRange) => {
    setRest(null);
    if (skipToOrdinal(start, startOffset) && !isPlaying) togglePlay();
  };
  const translate = (passage: ReaderSelection, target: WordBankLanguage) => {
    const text = highlightText(playbackSegments, translationRange(playbackSegments, passage));
    if (!text) return;
    setRest(null);
    setTranslating({
      text,
      segmentKey: (playbackSegments.find((segment) => segment.ordinal === passage.start)?.key || 'selection').slice(0, 512),
      source: passageLanguage(text, resolvedLanguage),
      target,
      selection: { ...passage, plan: playbackSegments },
    });
  };
  const targetsFor = (passage: HighlightRange) => translationTargets(
    passageLanguage(highlightText(playbackSegments, passage), resolvedLanguage), studyLanguages,
  );
  const shownSelection = selection?.plan === playbackSegments && !samePassage(selection, translating?.selection) ? selection : null;
  const resting: ReaderSelection | null = rest && !selection
    ? { start: rest.ordinal, end: rest.ordinal, startOffset: rest.sentence.start, endOffset: rest.sentence.end, rect: rest.bounds, clear: () => {} }
    : null;

  return (
    <ReaderHighlightsContext.Provider value={value}>
      {children}
      {enabled && shownSelection ? (
        <PassageToolbar
          bounds={shownSelection.rect}
          x={(shownSelection.rect.left + shownSelection.rect.right) / 2}
          targets={targetsFor(shownSelection)}
          onRead={() => {
            const live = liveSelection() ?? shownSelection;
            live.clear();
            readFrom(live);
          }}
          onTranslate={(target) => translate(liveSelection() ?? shownSelection, target)}
          onDismiss={() => shownSelection.clear()}
        >
          <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-line" />
          {!coverage.covered ? (
            <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => apply(liveSelection() ?? shownSelection, false)}>
              <HighlighterIcon aria-hidden="true" className="h-3.5 w-3.5" />Highlight
            </Button>
          ) : null}
          {coverage.overlaps ? (
            <Button size="sm" variant="ghost" className="gap-1.5" onClick={() => apply(liveSelection() ?? shownSelection, true)}>
              <HighlighterIcon aria-hidden="true" className="h-3.5 w-3.5" />Remove highlighting
            </Button>
          ) : null}
        </PassageToolbar>
      ) : null}
      {enabled && resting && rest ? (
        <PassageToolbar
          bounds={resting.rect}
          x={rest.x}
          targets={targetsFor(resting)}
          onRead={() => readFrom(resting)}
          onTranslate={(target) => translate(resting, target)}
          onDismiss={() => setRest(null)}
          onPointerEnter={keepRest}
          onPointerLeave={leaveRest}
        />
      ) : null}
      {translating ? (
        <TranslationPanel
          key={`${translating.selection.start}:${translating.target}:${translating.text}`}
          documentId={documentId}
          passage={translating}
          onClose={() => setTranslating(null)}
        />
      ) : null}
    </ReaderHighlightsContext.Provider>
  );
}

function samePassage(left: HighlightRange, right: HighlightRange | undefined): boolean {
  return right !== undefined && left.start === right.start && left.end === right.end
    && left.startOffset === right.startOffset && left.endOffset === right.endOffset;
}

/**
 * Report the selection in `doc` to `sink` through `resolve`, which maps it to
 * precise plan ranges or null. `offset` moves a frame document's rects into the
 * top viewport. Returns the unbind.
 */
export function bindSelectionReporting(
  doc: Document,
  resolve: (range: Range) => HighlightRange | null,
  sink: SelectionSink,
  offset?: () => { x: number; y: number },
): () => void {
  const view = doc.defaultView;
  if (!view) return () => {};
  let timer: ReturnType<typeof setTimeout> | null = null;
  let reported = false;
  const read = (): ReaderSelection | null => {
    const selection = doc.getSelection();
    const range = selection && !selection.isCollapsed && selection.rangeCount > 0 && selection.toString().trim()
      ? selection.getRangeAt(0)
      : null;
    const ordinals = range ? resolve(range) : null;
    if (!range || !ordinals) return null;
    const bounds = range.getBoundingClientRect();
    const { x, y } = offset?.() ?? { x: 0, y: 0 };
    return {
      ...ordinals,
      rect: { left: bounds.left + x, top: bounds.top + y, right: bounds.right + x, bottom: bounds.bottom + y },
      clear: () => selection?.removeAllRanges(),
    };
  };
  const report = sink.report;
  const update = () => {
    timer = null;
    const next = read();
    if (next || reported) report(next);
    reported = next !== null;
  };
  const removeSource = sink.addSource(read);
  // Settle while a selection is dragged or scrolled rather than chase it.
  const schedule = () => {
    if (timer !== null) clearTimeout(timer);
    timer = setTimeout(update, 120);
  };
  doc.addEventListener('selectionchange', schedule);
  doc.addEventListener('pointerup', schedule);
  doc.addEventListener('scroll', schedule, true);
  view.addEventListener('resize', schedule);
  // The ready reader replaces its disabled selection sink after paint. A
  // selection made during that handoff must still offer its action even if
  // its selectionchange event preceded this binding.
  schedule();
  return () => {
    if (timer !== null) clearTimeout(timer);
    removeSource();
    doc.removeEventListener('selectionchange', schedule);
    doc.removeEventListener('pointerup', schedule);
    doc.removeEventListener('scroll', schedule, true);
    view.removeEventListener('resize', schedule);
    if (reported) report(null);
  };
}
