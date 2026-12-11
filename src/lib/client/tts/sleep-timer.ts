/** Wall-clock choices. End-of-chapter uses the outline the reader already derived. */
export const SLEEP_TIMER_MINUTES = [15, 30, 45, 60] as const;

export type SleepTimer =
  | { kind: 'off' }
  | { kind: 'duration'; minutes: number; endsAtMs: number }
  | { kind: 'chapter'; endOrdinal: number };

export type SleepTimerView = {
  active: boolean;
  due: boolean;
  label: string;
};

const CHAPTER_END_SLACK_MS = 40;

export function startDurationTimer(minutes: number, nowMs: number): SleepTimer {
  return { kind: 'duration', minutes, endsAtMs: nowMs + minutes * 60_000 };
}

/** More time on a running duration timer. Other timers are left as they are. */
export function extendDurationTimer(timer: SleepTimer, minutes: number): SleepTimer {
  if (timer.kind !== 'duration') return timer;
  return { kind: 'duration', minutes: timer.minutes + minutes, endsAtMs: timer.endsAtMs + minutes * 60_000 };
}

export function formatSleepRemaining(remainingMs: number): string {
  const totalSeconds = Math.max(0, Math.ceil(remainingMs / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

/**
 * A duration timer is due on the wall clock. A chapter timer is due when the
 * playhead reaches the end of the armed chapter, or has already moved past it.
 * Pausing is the caller's job; this only decides.
 */
export function sleepTimerView(input: {
  timer: SleepTimer;
  nowMs: number;
  ordinal: number | null;
  playbackTimeMs: number;
  segments: readonly { ordinal: number; endMs: number }[];
}): SleepTimerView {
  const { timer } = input;
  if (timer.kind === 'off') return { active: false, due: false, label: 'Sleep' };
  if (timer.kind === 'duration') {
    const remainingMs = timer.endsAtMs - input.nowMs;
    return {
      active: true,
      due: remainingMs <= 0,
      label: formatSleepRemaining(remainingMs),
    };
  }
  const end = input.segments.find((segment) => segment.ordinal === timer.endOrdinal);
  const reachedClock = !!end && end.endMs > 0 && input.playbackTimeMs >= end.endMs - CHAPTER_END_SLACK_MS;
  const passed = input.ordinal !== null && input.ordinal > timer.endOrdinal;
  return { active: true, due: reachedClock || passed, label: 'Chapter' };
}
