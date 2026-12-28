const TICK_MS = 5_000;
/**
 * Browsers slow a background page's timers to one a minute. Anything longer is
 * a computer that slept, and nobody listened to that.
 */
const LONGEST_TICK_MS = 65_000;
const LOCK_NAME = 'openreader:listening';

/**
 * Reports the seconds that pass until it is stopped. Only one tab reports at a
 * time: two books playing at once are still one person listening.
 */
export function startListeningClock(
  onSeconds: (seconds: number) => void,
  now: () => number = () => performance.now(),
  locks: LockManager | null = typeof navigator === 'undefined' ? null : navigator.locks ?? null,
): () => void {
  let stopCounting: (() => void) | null = null;
  const count = () => {
    let since = now();
    const tick = () => {
      const at = now();
      onSeconds(Math.min(LONGEST_TICK_MS, Math.max(0, at - since)) / 1000);
      since = at;
    };
    const timer = setInterval(tick, TICK_MS);
    return () => {
      clearInterval(timer);
      tick();
    };
  };
  if (!locks) return count();

  const waiting = new AbortController();
  let stopped = false;
  void locks.request(LOCK_NAME, { signal: waiting.signal }, () => new Promise<void>((release) => {
    if (stopped) {
      release();
      return;
    }
    const stop = count();
    stopCounting = () => {
      stop();
      release();
    };
  })).catch(() => undefined);
  return () => {
    stopped = true;
    waiting.abort();
    stopCounting?.();
    stopCounting = null;
  };
}
