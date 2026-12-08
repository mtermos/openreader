'use client';

import { useEffect, useRef } from 'react';
import { useTTS } from '@/contexts/TTSContext';

/**
 * Plays a sentence opened from a saved word. The existing play path uses the
 * cached audio when that sentence was already generated.
 */
export function HearLinkedSentence({ enabled, segmentKey }: { enabled: boolean; segmentKey: string | null }) {
  const { currentSentenceOrdinal, isPlaying, playbackPlanReady, playbackSegments, togglePlay } = useTTS();
  const started = useRef(false);

  useEffect(() => {
    if (!enabled || !segmentKey || started.current || !playbackPlanReady) return;
    if (isPlaying) {
      started.current = true;
      return;
    }
    const segment = playbackSegments.find((entry) => entry.key === segmentKey);
    if (!segment || currentSentenceOrdinal !== segment.ordinal) return;
    started.current = true;
    togglePlay();
  }, [currentSentenceOrdinal, enabled, isPlaying, playbackPlanReady, playbackSegments, segmentKey, togglePlay]);

  return null;
}
