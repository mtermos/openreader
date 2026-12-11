'use client';

import { useEffect, useEffectEvent, useState } from 'react';
import { ClockIcon } from '@/components/icons/Icons';
import { PopoverRoot, PopoverSurface, PopoverTrigger, Tooltip, cn } from '@/components/ui';
import {
  extendDurationTimer,
  SLEEP_TIMER_MINUTES,
  sleepTimerView,
  startDurationTimer,
  type SleepTimer,
} from '@/lib/client/tts/sleep-timer';

const SLEEP_EXTEND_MINUTES = 5;
import { chapterIndexForOrdinal, type ReaderChapter } from '@openreader/tts/chapters';
import { useInterfaceLanguage } from '@/hooks/useInterfaceLanguage';
import { interfaceMinutes } from '@/lib/shared/interface-language';

const rowClass = 'flex w-full items-center rounded-md px-2 py-1.5 text-left text-xs text-foreground hover:bg-accent-wash hover:text-accent';

/**
 * Pauses the open reader when a wall-clock timer ends, or when the playhead
 * reaches the end of the current chapter. It only calls the existing pause
 * command, so the canonical timeline stays put.
 */
export function SleepTimerControl({
  disabled = false,
  chapters,
  currentOrdinal,
  isPlaying,
  playbackTimeMs,
  segments,
  pause,
}: {
  disabled?: boolean;
  chapters: readonly ReaderChapter[];
  currentOrdinal: number | null;
  isPlaying: boolean;
  playbackTimeMs: number;
  segments: readonly { ordinal: number; endMs: number }[];
  pause: () => void;
}) {
  const [timer, setTimer] = useState<SleepTimer>({ kind: 'off' });
  const [nowMs, setNowMs] = useState(() => Date.now());
  const chapterIndex = chapterIndexForOrdinal(chapters, currentOrdinal);
  const chapter = chapterIndex >= 0 ? chapters[chapterIndex] : undefined;

  useEffect(() => {
    if (timer.kind !== 'duration') return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [timer]);

  const view = sleepTimerView({ timer, nowMs, ordinal: currentOrdinal, playbackTimeMs, segments });
  const { language, text } = useInterfaceLanguage();
  const sleepLabel = view.active ? `${text('sleepTimer')} ${view.label}` : text('sleepTimer');

  // A due timer turns itself off while rendering, then the effect pauses once.
  const [firedCount, setFiredCount] = useState(0);
  if (view.due) {
    setTimer({ kind: 'off' });
    setFiredCount((count) => count + 1);
  }
  const pauseWhenFired = useEffectEvent(() => {
    if (isPlaying) pause();
  });
  useEffect(() => {
    if (firedCount > 0) pauseWhenFired();
  }, [firedCount]);

  return (
    <PopoverRoot className="relative">
      {({ close }) => (
        <>
          <Tooltip label={sleepLabel} side="top">
            <PopoverTrigger
              disabled={disabled}
              aria-label={sleepLabel}
              aria-pressed={view.active}
              className={cn(
                'inline-flex items-center gap-1 px-1.5 py-0.5 text-xs sm:px-2 sm:py-1 sm:text-sm',
                view.active ? 'text-accent' : 'text-soft',
              )}
            >
              <ClockIcon className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              <span className="tabular-nums">{view.active ? view.label : text('sleep')}</span>
            </PopoverTrigger>
          </Tooltip>
          <PopoverSurface anchor="top" className="w-44" flush>
            <div className="p-1" role="group" aria-label={text('sleepTimer')}>
              {SLEEP_TIMER_MINUTES.map((minutes) => (
                <button
                  key={minutes}
                  type="button"
                  className={rowClass}
                  onClick={() => {
                    const now = Date.now();
                    setNowMs(now);
                    setTimer(startDurationTimer(minutes, now));
                    close();
                  }}
                >
                  {interfaceMinutes(language, minutes)}
                </button>
              ))}
              <button
                type="button"
                className={cn(rowClass, 'disabled:pointer-events-none disabled:opacity-40')}
                disabled={!chapter}
                onClick={() => {
                  if (!chapter) return;
                  setTimer({ kind: 'chapter', endOrdinal: chapter.endOrdinal });
                  close();
                }}
              >
                {text('endOfChapter')}
              </button>
              {timer.kind === 'duration' ? (
                <button
                  type="button"
                  className={rowClass}
                  onClick={() => { setTimer(extendDurationTimer(timer, SLEEP_EXTEND_MINUTES)); close(); }}
                >
                  {`+ ${interfaceMinutes(language, SLEEP_EXTEND_MINUTES)}`}
                </button>
              ) : null}
              {view.active ? (
                <button type="button" className={rowClass} onClick={() => { setTimer({ kind: 'off' }); close(); }}>
                  {text('turnOff')}
                </button>
              ) : null}
            </div>
          </PopoverSurface>
        </>
      )}
    </PopoverRoot>
  );
}
