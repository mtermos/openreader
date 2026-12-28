import { eq, sql } from 'drizzle-orm';
import { db } from '@openreader/database';
import { runInDbTransaction } from '@openreader/database/run-in-transaction';
import { studyDays, userPreferences } from '@openreader/database/schema';
import { parseStoredPreferences } from '@/lib/server/user/preferences-store';
import { addCalendarDays, calendarDay, isCalendarDay } from '@/lib/shared/calendar-day';
import {
  normalizeListeningGoalMinutes,
  STUDY_LANGUAGES,
  studyMoments,
  studySummary,
  type StudyDayRow,
  type StudyEntry,
  type StudyLanguage,
  type StudyMoment,
  type StudySummary,
} from '@/lib/shared/study-progress';

const DAY_SECONDS = 24 * 60 * 60;
const MAX_ANSWERS = 10_000;
/** A page may hold back what it could not send, but not for longer than this. */
const OLDEST_ENTRY_DAYS = 7;
const MAX_ENTRIES = (OLDEST_ENTRY_DAYS + 2) * STUDY_LANGUAGES.length;

/** The reader's own date: this computer's, or a day either side of it in another time zone. */
export function parseStudyToday(value: unknown, now = new Date()): string | null {
  if (!isCalendarDay(value)) return null;
  const here = calendarDay(now);
  return value >= addCalendarDays(here, -1) && value <= addCalendarDays(here, 1) ? value : null;
}

function count(value: unknown, max: number): number | null {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= max ? value : null;
}

/** The entries of a request, or null when any of them is not a valid addition. */
export function parseStudyEntries(value: unknown, today: string): StudyEntry[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_ENTRIES) return null;
  const oldest = addCalendarDays(today, -OLDEST_ENTRY_DAYS);
  const entries: StudyEntry[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') return null;
    const record = item as Record<string, unknown>;
    const listenedSeconds = count(record.listenedSeconds, DAY_SECONDS);
    const answers = count(record.answers, MAX_ANSWERS);
    const correctAnswers = count(record.correctAnswers, MAX_ANSWERS);
    if (!isCalendarDay(record.day) || record.day > today || record.day < oldest) return null;
    if (!STUDY_LANGUAGES.includes(record.language as StudyLanguage)) return null;
    if (listenedSeconds === null || answers === null || correctAnswers === null || correctAnswers > answers) return null;
    entries.push({ day: record.day, language: record.language as StudyLanguage, listenedSeconds, answers, correctAnswers });
  }
  return entries;
}

async function readDays(connection: typeof db, userId: string): Promise<StudyDayRow[]> {
  return await connection.select({
    day: studyDays.day,
    language: studyDays.language,
    listenedSeconds: studyDays.listenedSeconds,
    answers: studyDays.answers,
    correctAnswers: studyDays.correctAnswers,
    carriedOver: studyDays.carriedOver,
  }).from(studyDays).where(eq(studyDays.userId, userId)) as StudyDayRow[];
}

export async function readStudySummary(userId: string, today: string): Promise<StudySummary> {
  return studySummary(await readDays(db, userId), today);
}

/**
 * Adds to the stored days, never replaces them, so two tabs or devices both
 * count. The history before and after is read in the same transaction, so each
 * goal or milestone is reported to exactly one caller.
 */
export async function addStudyEntries(
  userId: string,
  today: string,
  entries: readonly StudyEntry[],
): Promise<{ summary: StudySummary; moments: StudyMoment[] }> {
  return runInDbTransaction(async (connection: typeof db) => {
    const before = studySummary(await readDays(connection, userId), today);
    for (const entry of entries) {
      await connection.insert(studyDays).values({ userId, ...entry }).onConflictDoUpdate({
        target: [studyDays.userId, studyDays.day, studyDays.language],
        set: {
          listenedSeconds: sql`min(${DAY_SECONDS}, ${studyDays.listenedSeconds} + ${entry.listenedSeconds})`,
          answers: sql`${studyDays.answers} + ${entry.answers}`,
          correctAnswers: sql`${studyDays.correctAnswers} + ${entry.correctAnswers}`,
        },
      });
    }
    const [preferences] = await connection.select({ dataJson: userPreferences.dataJson })
      .from(userPreferences).where(eq(userPreferences.userId, userId)).limit(1);
    const goalMinutes = normalizeListeningGoalMinutes(parseStoredPreferences(preferences?.dataJson).listeningGoalMinutes);
    const summary = studySummary(await readDays(connection, userId), today);
    return { summary, moments: studyMoments(before, summary, goalMinutes) };
  });
}
