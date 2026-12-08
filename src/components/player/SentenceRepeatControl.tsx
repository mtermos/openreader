'use client';

import { useEffect, useRef, useState } from 'react';
import { Tooltip, cn } from '@/components/ui';
import { sentenceRepeatHold, type RepeatHoldSegment } from '@/lib/client/tts/sentence-repeat-hold';

/**
 * After each spoken sentence, pause on the same timeline long enough to say
 * it, then resume. A seek or a manual play cancels the wait.
 */
export function SentenceRepeatControl({
  disabled = false,
  isPlaying,
  playbackTimeMs,
  segments,
  pause,
  suspended = false,
  togglePlay,
}: {
  disabled?: boolean;
  isPlaying: boolean;
  playbackTimeMs: number;
  segments: readonly RepeatHoldSegment[];
  pause: () => void;
  /** A translation is speaking, so the pause must not resume the book. */
  suspended?: boolean;
  togglePlay: () => void;
}) {
  const [enabled, setEnabled] = useState(false);
  const [holding, setHolding] = useState(false);
  const previousRef = useRef(playbackTimeMs);
  const heldOrdinalRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdingRef = useRef(false);
  const playingRef = useRef(isPlaying);
  playingRef.current = isPlaying;

  const cancelHold = () => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
    if (!holdingRef.current) return;
    holdingRef.current = false;
    setHolding(false);
  };

  useEffect(() => {
    const previous = previousRef.current;
    previousRef.current = playbackTimeMs;
    if (!enabled || suspended) {
      heldOrdinalRef.current = null;
      cancelHold();
      return;
    }
    if (holdingRef.current) {
      if (isPlaying || Math.abs(playbackTimeMs - previous) > 750) cancelHold();
      return;
    }
    if (!isPlaying) return;
    const inside = segments.find((segment) => playbackTimeMs >= segment.startMs + 300 && playbackTimeMs < segment.endMs - 80);
    if (inside && inside.ordinal !== heldOrdinalRef.current) heldOrdinalRef.current = null;
    const hold = sentenceRepeatHold(segments, previous, playbackTimeMs, heldOrdinalRef.current);
    if (!hold) return;
    heldOrdinalRef.current = hold.ordinal;
    holdingRef.current = true;
    setHolding(true);
    pause();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      holdingRef.current = false;
      setHolding(false);
      if (!playingRef.current) togglePlay();
    }, hold.holdMs);
  }, [enabled, isPlaying, pause, playbackTimeMs, segments, suspended, togglePlay]);

  useEffect(() => () => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
  }, []);

  return (
    <Tooltip label={holding ? 'Your turn to say the sentence' : 'Pause after each sentence so you can say it'} side="top">
      <button
        type="button"
        disabled={disabled}
        aria-pressed={enabled}
        aria-label={holding ? 'Your turn to say the sentence' : 'Pause after each sentence'}
        className={cn(
          'inline-flex items-center px-1.5 py-0.5 text-xs sm:px-2 sm:py-1 sm:text-sm disabled:opacity-40',
          enabled ? 'text-accent' : 'text-soft',
        )}
        onClick={() => setEnabled((value) => !value)}
      >
        {holding ? 'Your turn' : 'Say it'}
      </button>
    </Tooltip>
  );
}
