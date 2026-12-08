import { describe, expect, test } from 'vitest';
import { sentenceRepeatHold, type RepeatHoldSegment } from '@/lib/client/tts/sentence-repeat-hold';

const segments: RepeatHoldSegment[] = [
  { ordinal: 0, startMs: 0, endMs: 4_000, generated: true, durationSource: 'exact' },
  { ordinal: 1, startMs: 4_000, endMs: 4_400, generated: true, durationSource: 'exact' },
  { ordinal: 2, startMs: 4_400, endMs: 30_000, generated: true, durationSource: 'exact' },
];

describe('pause after a sentence', () => {
  test('holds for the sentence just finished, within one and twelve seconds', () => {
    expect(sentenceRepeatHold(segments, 3_800, 3_960, null)).toEqual({ ordinal: 0, holdMs: 4_000 });
    expect(sentenceRepeatHold(segments, 4_200, 4_360, null)).toEqual({ ordinal: 1, holdMs: 1_000 });
    expect(sentenceRepeatHold(segments, 29_800, 29_960, null)).toBeNull();
  });

  test('ignores seeks, estimates, and a sentence already held', () => {
    expect(sentenceRepeatHold(segments, 1_000, 5_000, null)).toBeNull();
    expect(sentenceRepeatHold(segments, 4_000, 3_900, null)).toBeNull();
    expect(sentenceRepeatHold([
      { ordinal: 0, startMs: 0, endMs: 4_000, generated: false, durationSource: 'estimated' },
      { ordinal: 1, startMs: 4_000, endMs: 8_000, generated: true, durationSource: 'exact' },
    ], 3_800, 3_960, null)).toBeNull();
    expect(sentenceRepeatHold(segments, 3_800, 3_960, 0)).toBeNull();
  });

  test('a sentence longer than twelve seconds still waits twelve', () => {
    expect(sentenceRepeatHold([
      { ordinal: 0, startMs: 0, endMs: 20_000, generated: true, durationSource: 'exact' },
      { ordinal: 1, startMs: 20_000, endMs: 21_000, generated: true, durationSource: 'exact' },
    ], 19_800, 19_960, null)?.holdMs).toBe(12_000);
  });
});
