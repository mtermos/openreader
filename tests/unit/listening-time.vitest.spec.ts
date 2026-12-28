import { describe, expect, test } from 'vitest';
import { cachedListeningRemainingMs, formatListeningRemaining } from '@/lib/shared/listening-time';

const exact = (startMs: number, endMs: number) => ({
  startMs, endMs, generated: true, durationSource: 'exact' as const,
});
const estimated = (startMs: number, endMs: number) => ({
  startMs, endMs, generated: false, durationSource: 'estimated' as const,
});

describe('cached listening time', () => {
  test('counts only exact audio still ahead of the cursor', () => {
    const segments = [exact(0, 10_000), exact(10_000, 25_000), estimated(25_000, 90_000)];
    expect(cachedListeningRemainingMs(segments, 4_000)).toBe(21_000);
    expect(cachedListeningRemainingMs(segments, 10_000)).toBe(15_000);
    expect(cachedListeningRemainingMs(segments, 25_000)).toBe(0);
    expect(cachedListeningRemainingMs([estimated(0, 90_000)], 0)).toBeNull();
  });

  test('formats a library label and hides an empty remainder', () => {
    expect(formatListeningRemaining(20_000, 'en')).toBe('<1 min left');
    expect(formatListeningRemaining(90_000, 'en')).toBe('2 min left');
    expect(formatListeningRemaining(3_600_000, 'en')).toBe('1 h left');
    expect(formatListeningRemaining(5_400_000, 'en')).toBe('1 h 30 min left');
    expect(formatListeningRemaining(5_400_000, 'fr')).toBe('Reste 1 h 30 min');
    expect(formatListeningRemaining(5_400_000, 'ar')).toBe('بقي 1 س 30 د');
    expect(formatListeningRemaining(3_600_000, 'ar')).toBe('بقي 1 س');
    expect(formatListeningRemaining(0, 'en')).toBeNull();
    expect(formatListeningRemaining(null, 'en')).toBeNull();
  });
});
