import { addCalendarDays } from '@/lib/shared/calendar-day';
import { dictationMatches } from '@/lib/client/tts/dictation';
import type { WordBankEntry } from '@/lib/shared/word-bank';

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
