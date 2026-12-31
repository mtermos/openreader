'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, type MutableRefObject } from 'react';

import {
  pdfAnchorPage,
  resolveDocumentAnchorSelectionOrdinal,
  resolveEpubPlanBackedSelection,
  type PlaybackAnchor,
} from '@/lib/client/tts/playback-selection';
import type { TtsPlaybackPlan } from '@/lib/shared/playback-plan';
import { sentenceSpans, type SentenceCue } from '@/lib/shared/spoken-sentence';
import type { TTSSegmentLocator } from '@/types/client';
import type { TTSLocation } from '@/types/tts';
import type { ReaderType } from '@/types/user-state';
import type { CanonicalTtsSegment } from '@openreader/tts/segment-plan';
import { isStableEpubLocator } from '@openreader/tts/types';

export type EpubRenderedAnchorInput = {
  locator: TTSSegmentLocator | null;
  hasReadableText: boolean;
  shouldPause?: boolean;
  preservePlaybackCursor?: boolean;
};

export type EpubRenderedAnchorResult =
  | { status: 'waiting-plan' }
  | { status: 'empty-plan' }
  | { status: 'non-text' }
  | { status: 'invalid-anchor' }
  | { status: 'unmapped-anchor' }
  | { status: 'selected'; ordinal: number };

export type EpubPlanLocatorResult =
  | { status: 'waiting-plan' }
  | { status: 'empty-plan' }
  | { status: 'invalid-locator' }
  | { status: 'unmapped-locator' }
  | { status: 'selected'; ordinal: number; displayLocator: TTSSegmentLocator };

type UseTtsDocumentNavigationInput = {
  activeReaderType: ReaderType;
  isPlaying: boolean;
  sentences: string[];
  advanceRef: MutableRefObject<((backwards?: boolean) => void | Promise<void>) | null>;
  isPlayingRef: MutableRefObject<boolean>;
  playbackIntentRef: MutableRefObject<number>;
  playbackAnchorRef: MutableRefObject<PlaybackAnchor | null>;
  playbackPlanReady: boolean;
  playbackPlanRef: MutableRefObject<TtsPlaybackPlan | null>;
  playbackSegmentsRef: MutableRefObject<CanonicalTtsSegment[]>;
  selectedOrdinalRef: MutableRefObject<number | null>;
  /** Where in the selected segment's text the sentence being spoken starts. */
  spokenOffset: number;
  cancelPendingSeek: () => void;
  pauseActivePlayback: () => void;
  seekPlaybackToOrdinal: (ordinal: number, sentence?: Pick<SentenceCue, 'start' | 'length'>) => boolean;
  onExplicitNavigation: () => void;
  syncActivePlaybackToOrdinal: (ordinal: number) => boolean;
  selectPlaybackSegment: (segment: CanonicalTtsSegment | null | undefined) => boolean;
  setCurrDocPage: (location: TTSLocation) => void;
  setIsPlaying: (isPlaying: boolean) => void;
  setIsProcessing: (isProcessing: boolean) => void;
  setPlaybackAnchor: (anchor: PlaybackAnchor | null) => void;
  setSelectedOrdinal: (ordinal: number | null) => void;
  syncPlaybackLocator: (locator: TTSSegmentLocator | null) => void;
  /** The playing document ran past its last sentence. */
  onPlaybackCompleted?: () => void;
};

export function useTtsDocumentNavigation(input: UseTtsDocumentNavigationInput) {
  const {
    activeReaderType,
    isPlaying,
    sentences,
    advanceRef,
    isPlayingRef,
    playbackIntentRef,
    playbackAnchorRef,
    playbackPlanReady,
    playbackPlanRef,
    playbackSegmentsRef,
    selectedOrdinalRef,
    spokenOffset,
    cancelPendingSeek,
    pauseActivePlayback,
    seekPlaybackToOrdinal,
    onExplicitNavigation,
    syncActivePlaybackToOrdinal,
    selectPlaybackSegment,
    setCurrDocPage,
    setIsPlaying,
    setIsProcessing,
    setPlaybackAnchor,
    setSelectedOrdinal,
    syncPlaybackLocator,
    onPlaybackCompleted,
  } = input;

  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying, isPlayingRef]);

  const pause = useCallback(() => {
    playbackIntentRef.current += 1;
    cancelPendingSeek();
    pauseActivePlayback();
    setIsPlaying(false);
  }, [
    cancelPendingSeek,
    pauseActivePlayback,
    playbackIntentRef,
    setIsPlaying,
  ]);

  const advance = useCallback(async (backwards = false) => {
    const currentIndex = playbackSegmentsRef.current.findIndex((segment) => segment.ordinal === selectedOrdinalRef.current);
    const nextIndex = currentIndex + (backwards ? -1 : 1);
    if (nextIndex < sentences.length && nextIndex >= 0) {
      selectPlaybackSegment(playbackSegmentsRef.current[nextIndex]);
      return;
    }
    setIsPlaying(false);
    if (!backwards && currentIndex >= 0) onPlaybackCompleted?.();
  }, [
    playbackSegmentsRef,
    selectedOrdinalRef,
    selectPlaybackSegment,
    sentences.length,
    setIsPlaying,
    onPlaybackCompleted,
  ]);
  useEffect(() => {
    advanceRef.current = advance;
  }, [advance, advanceRef]);

  const setDocumentPlaybackAnchor = useCallback((
    location: TTSLocation,
    hasReadableText: boolean,
    locator?: TTSSegmentLocator | null,
  ) => {
    let resolvedLocation: TTSLocation = location;
    let defaultLocator: TTSSegmentLocator | null = null;
    if (activeReaderType === 'pdf') {
      const page = pdfAnchorPage(location);
      if (page === null) {
        setIsProcessing(false);
        return;
      }
      resolvedLocation = page;
      defaultLocator = { readerType: 'pdf', page };
    } else if (activeReaderType === 'html') {
      defaultLocator = { readerType: 'html', location: String(resolvedLocation || '1') };
    }
    const nextAnchor: PlaybackAnchor = {
      text: '',
      location: resolvedLocation,
      locator: locator ?? defaultLocator,
      hasContent: hasReadableText,
    };
    playbackAnchorRef.current = nextAnchor;
    setPlaybackAnchor(nextAnchor);
    setCurrDocPage(resolvedLocation);

    // Page extraction describes the visible PDF, which can now be browsed
    // independently. Bootstrap already selected the durable playback cursor.
    if (selectedOrdinalRef.current !== null) {
      setIsProcessing(false);
      return;
    }

    const selectedOrdinal = activeReaderType === 'pdf' || activeReaderType === 'html'
      ? resolveDocumentAnchorSelectionOrdinal({
        plan: playbackSegmentsRef.current,
        readerType: activeReaderType,
        location: resolvedLocation,
        selectedOrdinal: selectedOrdinalRef.current,
      })
      : null;
    if (selectedOrdinal !== null) {
      setSelectedOrdinal(selectedOrdinal);
    } else if (playbackPlanRef.current) {
      setSelectedOrdinal(null);
    }
    setIsProcessing(false);
  }, [
    activeReaderType,
    playbackAnchorRef,
    playbackPlanRef,
    playbackSegmentsRef,
    selectedOrdinalRef,
    setCurrDocPage,
    setIsProcessing,
    setPlaybackAnchor,
    setSelectedOrdinal,
  ]);

  const reconcileEpubRenderedAnchor = useCallback((
    rendered: EpubRenderedAnchorInput,
  ): EpubRenderedAnchorResult => {
    const renderedLocation: TTSLocation = isStableEpubLocator(rendered.locator)
      ? `epub:${rendered.locator.spineIndex}:${encodeURIComponent(rendered.locator.spineHref)}:${rendered.locator.charOffset}`
      : 1;
    const nextAnchor: PlaybackAnchor = {
      text: '',
      location: renderedLocation,
      locator: rendered.locator,
      hasContent: rendered.hasReadableText,
    };
    playbackAnchorRef.current = nextAnchor;
    setPlaybackAnchor(nextAnchor);
    setCurrDocPage(renderedLocation);

    if (!playbackPlanReady || !playbackPlanRef.current) return { status: 'waiting-plan' };

    if (!rendered.hasReadableText) {
      if (rendered.preservePlaybackCursor) {
        setIsProcessing(false);
        return { status: 'non-text' };
      }
      pauseActivePlayback();
      setIsPlaying(false);
      setSelectedOrdinal(null);
      setIsProcessing(false);
      return { status: 'non-text' };
    }

    const resolution = resolveEpubPlanBackedSelection({
      plan: playbackSegmentsRef.current,
      locator: rendered.locator,
    });
    const preservePlaybackCursor = rendered.preservePlaybackCursor === true;
    if (resolution.status === 'invalid-anchor' || resolution.status === 'unmapped-anchor') {
      return resolution;
    }

    if (rendered.shouldPause && !preservePlaybackCursor) {
      pauseActivePlayback();
      setIsPlaying(false);
    }

    if (resolution.status === 'empty-plan') {
      if (!preservePlaybackCursor) setSelectedOrdinal(null);
      setIsProcessing(false);
      return resolution;
    }

    if (!preservePlaybackCursor) {
      setSelectedOrdinal(resolution.ordinal);
      if (!rendered.shouldPause) syncActivePlaybackToOrdinal(resolution.ordinal);
    }
    setIsProcessing(false);
    return { status: 'selected', ordinal: resolution.ordinal };
  }, [
    pauseActivePlayback,
    playbackAnchorRef,
    playbackPlanReady,
    playbackPlanRef,
    playbackSegmentsRef,
    syncActivePlaybackToOrdinal,
    setCurrDocPage,
    setIsPlaying,
    setIsProcessing,
    setPlaybackAnchor,
    setSelectedOrdinal,
  ]);

  const resolveEpubPlanLocator = useCallback((
    savedLocator: TTSSegmentLocator | null,
  ): EpubPlanLocatorResult => {
    if (!playbackPlanReady || !playbackPlanRef.current) return { status: 'waiting-plan' };
    const plan = playbackSegmentsRef.current;
    if (plan.length === 0) {
      return { status: 'empty-plan' };
    }

    if (!savedLocator) {
      const first = plan[0];
      if (!first || !isStableEpubLocator(first.ownerLocator)) return { status: 'invalid-locator' };
      return {
        status: 'selected',
        ordinal: first.ordinal,
        displayLocator: first.ownerLocator,
      };
    }

    const resolution = resolveEpubPlanBackedSelection({ plan, locator: savedLocator });
    if (resolution.status === 'invalid-anchor') return { status: 'invalid-locator' };
    if (resolution.status === 'unmapped-anchor') return { status: 'unmapped-locator' };
    if (resolution.status === 'empty-plan') return { status: 'empty-plan' };
    return {
      status: 'selected',
      ordinal: resolution.ordinal,
      displayLocator: savedLocator,
    };
  }, [
    playbackPlanReady,
    playbackPlanRef,
    playbackSegmentsRef,
  ]);

  /**
   * Move playback to one worker-plan ordinal, or to a sentence inside it: a
   * tapped sentence, a search hit, or a chapter. It is the same command the previous/next sentence buttons
   * issue — a seek within the canonical session when a seek layout exists, or a
   * plain cursor move otherwise — so it never creates a playback session and
   * keeps the current play/pause intent.
   */
  const spokenOffsetRef = useRef(spokenOffset);
  useLayoutEffect(() => { spokenOffsetRef.current = spokenOffset; }, [spokenOffset]);
  const skipToOrdinal = useCallback((ordinal: number, offset = 0): boolean => {
    const segment = playbackSegmentsRef.current.find((entry) => entry.ordinal === ordinal);
    if (!segment) return false;
    onExplicitNavigation();
    spokenOffsetRef.current = offset;
    if (seekPlaybackToOrdinal(segment.ordinal, { start: offset, length: segment.text.length })) return true;
    selectPlaybackSegment(segment);
    syncPlaybackLocator(segment.ownerLocator);
    return true;
  }, [
    playbackSegmentsRef,
    onExplicitNavigation,
    seekPlaybackToOrdinal,
    selectPlaybackSegment,
    syncPlaybackLocator,
  ]);

  const skipForward = useCallback(() => {
    const at = playbackSegmentsRef.current.findIndex(segment => segment.ordinal === selectedOrdinalRef.current);
    const current = playbackSegmentsRef.current[at];
    const sentence = current && sentenceSpans(current.text).find((span) => span.start > spokenOffsetRef.current);
    if (sentence) {
      skipToOrdinal(current.ordinal, sentence.start);
      return;
    }
    const next = playbackSegmentsRef.current[at + 1];
    if (next) skipToOrdinal(next.ordinal);
  }, [playbackSegmentsRef, selectedOrdinalRef, skipToOrdinal]);

  const skipBackward = useCallback(() => {
    const at = playbackSegmentsRef.current.findIndex(segment => segment.ordinal === selectedOrdinalRef.current);
    const current = playbackSegmentsRef.current[at];
    const sentence = current && sentenceSpans(current.text).findLast((span) => span.start < spokenOffsetRef.current);
    if (sentence) {
      skipToOrdinal(current.ordinal, sentence.start);
      return;
    }
    const previous = playbackSegmentsRef.current[at - 1];
    if (previous) skipToOrdinal(previous.ordinal, sentenceSpans(previous.text).at(-1)?.start);
  }, [playbackSegmentsRef, selectedOrdinalRef, skipToOrdinal]);

  /** Replay the sentence being spoken. Same seek as skip, same session. */
  const repeatSentence = useCallback(() => {
    const ordinal = selectedOrdinalRef.current;
    if (ordinal === null) return;
    skipToOrdinal(ordinal, spokenOffsetRef.current);
  }, [selectedOrdinalRef, skipToOrdinal]);

  return {
    pause,
    reconcileEpubRenderedAnchor,
    repeatSentence,
    resolveEpubPlanLocator,
    setDocumentPlaybackAnchor,
    skipBackward,
    skipForward,
    skipToOrdinal,
  };
}
