'use client';

import { useCallback, useEffect, useRef } from 'react';
import { StudyRow } from '@/components/player/StudyMenu';
import { useLatestRef } from '@/hooks/useLatestRef';
import { sentenceRepeatHold, type RepeatHoldSegment } from '@/lib/client/tts/sentence-repeat-hold';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';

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
  enabled,
  onEnabledChange,
  onHoldingChange,
}: {
  disabled?: boolean;
  /** Owned by the player, so the bar can show the tool is on. */
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  onHoldingChange: (holding: boolean) => void;
  isPlaying: boolean;
  playbackTimeMs: number;
  segments: readonly RepeatHoldSegment[];
  pause: () => void;
  /** A translation is speaking, so the pause must not resume the book. */
  suspended?: boolean;
  togglePlay: () => void;
}) {
  const holdingChangeRef = useLatestRef(onHoldingChange);
  const previousRef = useRef(playbackTimeMs);
  const heldOrdinalRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdingRef = useRef(false);
  const playingRef = useLatestRef(isPlaying);

  const cancelHold = useCallback(() => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
    if (!holdingRef.current) return;
    holdingRef.current = false;
    holdingChangeRef.current(false);
  }, [holdingChangeRef]);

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
    holdingChangeRef.current(true);
    pause();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      holdingRef.current = false;
      holdingChangeRef.current(false);
      if (!playingRef.current) togglePlay();
    }, hold.holdMs);
  }, [cancelHold, enabled, holdingChangeRef, isPlaying, pause, playbackTimeMs, playingRef, segments, suspended, togglePlay]);

  useEffect(() => () => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
  }, []);

  const { text } = useInterfaceLanguage();
  return (
    <StudyRow
      label={text('sayItHint')}
      disabled={disabled}
      pressed={enabled}
      onClick={() => onEnabledChange(!enabled)}
    />
  );
}
