import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { startListeningClock } from '@/lib/client/study/listening-clock';
import { StudyRecorder } from '@/lib/client/study/study-recorder';
import type { StudyEntry } from '@/lib/shared/study-progress';

describe('the study recorder', () => {
  let now: Date;
  let sent: Array<{ today: string; entries: StudyEntry[] }>;
  let recorder: StudyRecorder;
  beforeEach(() => {
    now = new Date(2026, 11, 26, 23, 59, 50);
    sent = [];
    recorder = new StudyRecorder(() => now);
    recorder.connect(async (today, entries) => { sent.push({ today, entries }); });
  });

  test('an evening that crosses midnight fills both days', async () => {
    recorder.listened('fr', 10);
    now = new Date(2026, 11, 27, 0, 0, 5);
    recorder.listened('fr', 5);
    recorder.answered('fr', true);
    await recorder.flush();
    expect(sent).toEqual([{ today: '2026-12-27', entries: [
      { day: '2026-12-26', language: 'fr', listenedSeconds: 10, answers: 0, correctAnswers: 0 },
      { day: '2026-12-27', language: 'fr', listenedSeconds: 5, answers: 1, correctAnswers: 1 },
    ] }]);
  });

  test('fractions of a second wait for the next send', async () => {
    recorder.listened('en', 1.6);
    await recorder.flush();
    recorder.listened('en', 1.6);
    await recorder.flush();
    await recorder.flush();
    expect(sent.map((send) => send.entries[0]?.listenedSeconds)).toEqual([1, 2]);
  });

  test('what could not be sent goes with the next send', async () => {
    recorder.connect(async () => { throw new Error('offline'); });
    recorder.listened('en', 30);
    await recorder.flush();
    recorder.connect(async (today, entries) => { sent.push({ today, entries }); });
    recorder.listened('en', 30);
    await recorder.flush();
    expect(sent.map((send) => send.entries[0]?.listenedSeconds)).toEqual([60]);
  });

  test('a day the server would refuse does not hold the others back', async () => {
    recorder.listened('en', 30);
    now = new Date(2026, 11, 25, 12);
    recorder.listened('en', 20);
    await recorder.flush();
    expect(sent.flatMap((send) => send.entries.map((entry) => entry.day))).toEqual(['2026-12-25']);
    now = new Date(2027, 0, 20, 12);
    recorder.answered('en', false);
    await recorder.flush();
    expect(sent.at(-1)?.entries.map((entry) => entry.day)).toEqual(['2027-01-20']);
  });
});

describe('the listening clock', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  test('counts the time up to the moment it stops', () => {
    let at = 0;
    const heard: number[] = [];
    const stop = startListeningClock((seconds) => heard.push(seconds), () => at, null);
    at = 5_000;
    vi.advanceTimersByTime(5_000);
    at = 7_500;
    stop();
    expect(heard).toEqual([5, 2.5]);
    vi.advanceTimersByTime(20_000);
    expect(heard).toHaveLength(2);
  });

  test('a computer that slept was not listening', () => {
    let at = 0;
    const heard: number[] = [];
    const stop = startListeningClock((seconds) => heard.push(seconds), () => at, null);
    at = 8 * 60 * 60 * 1000;
    vi.advanceTimersByTime(5_000);
    stop();
    expect(heard[0]).toBe(65);
  });

  test('two tabs playing at once are one listener, and the second takes over', async () => {
    let held = Promise.resolve();
    // The part of the Web Locks API the clock uses: one holder at a time, in order.
    const locks = {
      request: (_name: string, options: LockOptions, callback: () => Promise<void>) => {
        const turn = held.then(() => {
          if (options.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
          return callback();
        });
        held = turn.catch(() => undefined);
        return turn;
      },
    } as unknown as LockManager;
    let at = 0;
    const heard = { first: 0, second: 0 };
    const stopFirst = startListeningClock((seconds) => { heard.first += seconds; }, () => at, locks);
    const stopSecond = startListeningClock((seconds) => { heard.second += seconds; }, () => at, locks);
    await vi.advanceTimersByTimeAsync(0);
    at = 5_000;
    await vi.advanceTimersByTimeAsync(5_000);
    expect(heard).toEqual({ first: 5, second: 0 });
    stopFirst();
    await vi.advanceTimersByTimeAsync(0);
    at = 10_000;
    await vi.advanceTimersByTimeAsync(5_000);
    stopSecond();
    expect(heard).toEqual({ first: 5, second: 5 });
  });
});
