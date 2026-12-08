import { dictationMatches } from '@/lib/client/tts/dictation';
import type { WordBankEntry } from '@/lib/shared/word-bank';

export type WordReviewState = {
  streak: number;
  lastDay: string | null;
};

export function calendarDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

export function addCalendarDays(day: string, days: number): string {
  const [year, month, date] = day.split('-').map(Number);
  const next = new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, date ?? 1));
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

/** Words with no review date, or a date that has arrived. */
export function dueWordEntries(entries: readonly WordBankEntry[], today: string): WordBankEntry[] {
  return entries.filter((entry) => entry.reviewOn === null || entry.reviewOn <= today);
}

export function reviewTranslationMatches(expected: string, typed: string): boolean {
  return dictationMatches(expected, typed);
}

/** A correct answer waits longer. A miss is due again tomorrow. */
export function applyWordReview(entry: WordBankEntry, correct: boolean, today: string): WordBankEntry {
  if (!correct) {
    return { ...entry, knowledge: 'new', reviewOn: addCalendarDays(today, 1) };
  }
  if (entry.knowledge === 'mastered') {
    return { ...entry, score: Math.min(100, entry.score + 1), reviewOn: addCalendarDays(today, 21) };
  }
  if (entry.knowledge === 'learning') {
    return { ...entry, knowledge: 'mastered', score: Math.min(100, entry.score + 1), reviewOn: addCalendarDays(today, 7) };
  }
  return { ...entry, knowledge: 'learning', score: Math.min(100, entry.score + 1), reviewOn: addCalendarDays(today, 1) };
}

/** The streak counts days with a review. The same day does not add another. */
export function recordReviewDay(state: WordReviewState, today: string): WordReviewState {
  if (state.lastDay === today) return state;
  if (state.lastDay === addCalendarDays(today, -1)) return { streak: state.streak + 1, lastDay: today };
  return { streak: 1, lastDay: today };
}

export function normalizeWordReview(value: unknown): WordReviewState {
  if (!value || typeof value !== 'object') return { streak: 0, lastDay: null };
  const record = value as Record<string, unknown>;
  const streak = typeof record.streak === 'number' && Number.isFinite(record.streak)
    ? Math.min(10000, Math.max(0, Math.round(record.streak)))
    : 0;
  const lastDay = typeof record.lastDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(record.lastDay)
    ? record.lastDay
    : null;
  return { streak, lastDay };
}
