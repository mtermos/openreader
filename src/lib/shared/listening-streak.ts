import { calendarDay, normalizeWordReview, recordReviewDay, type WordReviewState } from '@/lib/shared/word-review';

export type ListeningStreak = WordReviewState;

export function normalizeListeningStreak(value: unknown): ListeningStreak {
  return normalizeWordReview(value);
}

/** A day counts once, and only when it follows the previous listening day. */
export function recordListeningDay(state: ListeningStreak, today = calendarDay(new Date())): ListeningStreak {
  return recordReviewDay(state, today);
}
