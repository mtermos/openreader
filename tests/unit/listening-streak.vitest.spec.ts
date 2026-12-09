import { describe, expect, test } from 'vitest';
import { normalizeListeningStreak, recordListeningDay } from '@/lib/shared/listening-streak';

describe('listening streak', () => {
  test('counts consecutive listening days once each', () => {
    const first = recordListeningDay({ streak: 0, lastDay: null }, '2026-12-01');
    expect(first).toEqual({ streak: 1, lastDay: '2026-12-01' });
    expect(recordListeningDay(first, '2026-12-01')).toBe(first);
    expect(recordListeningDay(first, '2026-12-02')).toEqual({ streak: 2, lastDay: '2026-12-02' });
    expect(recordListeningDay(first, '2026-12-04')).toEqual({ streak: 1, lastDay: '2026-12-04' });
    expect(normalizeListeningStreak({ streak: 3.8, lastDay: 'nope' })).toEqual({ streak: 4, lastDay: null });
  });
});
