import { describe, expect, test } from 'vitest';
import {
  extendDurationTimer,
  formatSleepRemaining,
  sleepTimerView,
  startDurationTimer,
} from '@/lib/client/tts/sleep-timer';

const segments = [
  { ordinal: 0, endMs: 4_000 },
  { ordinal: 1, endMs: 9_000 },
];

describe('sleep timer', () => {
  test('counts a duration down on the wall clock and becomes due at the end', () => {
    const timer = startDurationTimer(15, 1_000);
    expect(timer).toEqual({ kind: 'duration', minutes: 15, endsAtMs: 15 * 60_000 + 1_000 });
    expect(sleepTimerView({
      timer, nowMs: 1_000, ordinal: 0, playbackTimeMs: 0, segments,
    })).toMatchObject({ active: true, due: false, label: '15:00' });
    expect(formatSleepRemaining(1_500)).toBe('0:02');
    expect(sleepTimerView({
      timer, nowMs: timer.kind === 'duration' ? timer.endsAtMs : 0, ordinal: 0, playbackTimeMs: 0, segments,
    })).toMatchObject({ due: true, label: '0:00' });
  });

  test('a chapter timer waits for that chapter’s last sentence', () => {
    const timer = { kind: 'chapter' as const, endOrdinal: 1 };
    expect(sleepTimerView({
      timer, nowMs: 0, ordinal: 1, playbackTimeMs: 5_000, segments,
    })).toMatchObject({ active: true, due: false, label: 'Chapter' });
    expect(sleepTimerView({
      timer, nowMs: 0, ordinal: 1, playbackTimeMs: 8_970, segments,
    })).toMatchObject({ due: true });
    expect(sleepTimerView({
      timer, nowMs: 0, ordinal: 2, playbackTimeMs: 1_000, segments: [],
    })).toMatchObject({ due: true });
  });

  test('an off timer never becomes due', () => {
    expect(sleepTimerView({
      timer: { kind: 'off' }, nowMs: 0, ordinal: 9, playbackTimeMs: 99_000, segments,
    })).toEqual({ active: false, due: false, label: 'Sleep' });
  });

  test('five more minutes move a running timer and leave other timers alone', () => {
    const running = startDurationTimer(15, 1_000);
    const extended = extendDurationTimer(running, 5);
    expect(extended).toEqual({ kind: 'duration', minutes: 20, endsAtMs: 1_000 + 20 * 60_000 });
    expect(sleepTimerView({ timer: extended, nowMs: 1_000 + 16 * 60_000, ordinal: null, playbackTimeMs: 0, segments: [] }))
      .toMatchObject({ active: true, due: false, label: '4:00' });
    const chapter = { kind: 'chapter', endOrdinal: 3 } as const;
    expect(extendDurationTimer(chapter, 5)).toBe(chapter);
    expect(extendDurationTimer({ kind: 'off' }, 5)).toEqual({ kind: 'off' });
  });
});
