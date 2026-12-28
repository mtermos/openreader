import { addCalendarDays, calendarDaysBetween, weekdayFromMonday } from '@/lib/shared/calendar-day';
import { offerReaderLanguage } from '@/lib/shared/reader-languages';

/** Minutes a reader can aim to listen each day. Zero turns the goal off. */
export const LISTENING_GOAL_MINUTES = [0, 5, 10, 15, 20, 30, 45, 60] as const;
export const DEFAULT_LISTENING_GOAL_MINUTES = 15;

export function normalizeListeningGoalMinutes(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(24 * 60, Math.max(0, Math.round(value)))
    : DEFAULT_LISTENING_GOAL_MINUTES;
}

/** Listening that makes a day count. One answer to a review, quiz or exercise counts too. */
export const DAY_COUNTS_AFTER_SECONDS = 60;
/** Days that count to earn a rest day, and how many can wait at once. */
export const REST_DAY_EVERY = 7;
export const REST_DAYS_HELD = 2;

/** Weeks shown in the calendar, this week included. */
export const CALENDAR_WEEKS = 26;

export const LISTENING_HOUR_MILESTONES = [1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500] as const;
export const ANSWER_MILESTONES = [10, 50, 100, 250, 500, 1000, 2500, 5000, 10000] as const;
export const STREAK_MILESTONES = [3, 7, 14, 30, 60, 100, 200, 365, 730, 1095] as const;

export type StudyLanguage = 'en' | 'fr' | 'ar' | 'other';
export const STUDY_LANGUAGES: readonly StudyLanguage[] = ['en', 'fr', 'ar', 'other'];

export function studyLanguage(language: string | null | undefined): StudyLanguage {
  return (offerReaderLanguage(language) as StudyLanguage | null) ?? 'other';
}

/** One day in one language, as stored. */
export type StudyDayRow = {
  day: string;
  language: StudyLanguage;
  listenedSeconds: number;
  answers: number;
  correctAnswers: number;
  /** A streak day from before minutes were kept. */
  carriedOver: boolean;
};

type StudyTotals = { listenedSeconds: number; answers: number; correctAnswers: number };

export type CalendarDay = StudyTotals & {
  day: string;
  /** `rest` is a missed day a rest day covered. */
  state: 'counted' | 'rest' | 'none';
};

export type MilestoneKind = 'listening' | 'answers' | 'streak';
export type MilestoneTrack = {
  kind: MilestoneKind;
  /** Hours, answers or days so far. Hours keep their fraction. */
  value: number;
  /** Reached marks, oldest first, with the day each was reached. */
  reached: Array<{ mark: number; day: string }>;
  /** Null once every mark is reached. */
  next: number | null;
};

export type StudySummary = {
  today: CalendarDay;
  streak: {
    /** Zero once a missed day was not covered. */
    current: number;
    best: number;
    /** False while the streak still waits for today. */
    todayCounts: boolean;
    restDays: number;
    /** Days that count until the next rest day. Null while no more can wait. */
    nextRestDayIn: number | null;
  };
  /** Whole weeks, Monday first, ending with today. */
  calendar: CalendarDay[];
  totals: StudyTotals & { days: number };
  languages: Array<StudyTotals & { language: StudyLanguage }>;
  milestones: MilestoneTrack[];
};

const NOTHING: StudyTotals = { listenedSeconds: 0, answers: 0, correctAnswers: 0 };

function add(a: StudyTotals, b: StudyTotals): StudyTotals {
  return {
    listenedSeconds: a.listenedSeconds + b.listenedSeconds,
    answers: a.answers + b.answers,
    correctAnswers: a.correctAnswers + b.correctAnswers,
  };
}

/**
 * Walks the days that count, oldest first. Every seventh earns a rest day, and
 * a gap the waiting rest days cover keeps the streak without adding to it. A
 * longer gap ends the streak and leaves the rest days behind with it.
 */
function walkStreak(countedDays: readonly string[], today: string) {
  const restedDays = new Set<string>();
  const marks: Array<{ mark: number; day: string }> = [];
  let current = 0;
  let best = 0;
  let restDays = 0;
  let towardRest = 0;
  let previous: string | null = null;

  /** Covers the missed days after `previous`, or ends the streak. */
  const cross = (missed: number) => {
    if (missed <= 0 || previous === null) return;
    if (missed <= restDays) {
      restDays -= missed;
      for (let offset = 1; offset <= missed; offset += 1) restedDays.add(addCalendarDays(previous, offset));
      return;
    }
    current = 0;
    restDays = 0;
    towardRest = 0;
  };

  for (const day of countedDays) {
    if (previous !== null) cross(calendarDaysBetween(previous, day) - 1);
    current += 1;
    if (current > best) {
      best = current;
      if ((STREAK_MILESTONES as readonly number[]).includes(best)) marks.push({ mark: best, day });
    }
    if (restDays < REST_DAYS_HELD) {
      towardRest += 1;
      if (towardRest === REST_DAY_EVERY) {
        towardRest = 0;
        restDays += 1;
      }
    }
    previous = day;
  }
  // Today is still open, so only the days before it can be missed.
  if (previous !== null) cross(calendarDaysBetween(previous, today) - 1);

  return {
    current,
    best,
    restDays,
    nextRestDayIn: restDays < REST_DAYS_HELD ? REST_DAY_EVERY - towardRest : null,
    todayCounts: previous === today,
    restedDays,
    marks,
  };
}

function track(
  kind: MilestoneKind,
  marks: readonly number[],
  value: number,
  reached: Array<{ mark: number; day: string }>,
): MilestoneTrack {
  return { kind, value, reached, next: marks.find((mark) => mark > value) ?? null };
}

/** Everything the app shows about studying, from the stored days alone. */
export function studySummary(rows: readonly StudyDayRow[], today: string): StudySummary {
  const byDay = new Map<string, StudyTotals & { carriedOver: boolean }>();
  const byLanguage = new Map<StudyLanguage, StudyTotals>();
  let totals = NOTHING;
  for (const row of rows) {
    // A clock that ran ahead may have left days that have not happened yet.
    if (row.day > today) continue;
    const day = byDay.get(row.day);
    byDay.set(row.day, { ...add(day ?? NOTHING, row), carriedOver: Boolean(day?.carriedOver) || row.carriedOver });
    byLanguage.set(row.language, add(byLanguage.get(row.language) ?? NOTHING, row));
    totals = add(totals, row);
  }

  const days = [...byDay.keys()].sort();
  const counted = days.filter((day) => {
    const entry = byDay.get(day)!;
    return entry.carriedOver || entry.answers > 0 || entry.listenedSeconds >= DAY_COUNTS_AFTER_SECONDS;
  });
  const countedSet = new Set(counted);
  const streak = walkStreak(counted, today);

  const hourMarks: MilestoneTrack['reached'] = [];
  const answerMarks: MilestoneTrack['reached'] = [];
  let seconds = 0;
  let correct = 0;
  for (const day of days) {
    seconds += byDay.get(day)!.listenedSeconds;
    correct += byDay.get(day)!.correctAnswers;
    while (hourMarks.length < LISTENING_HOUR_MILESTONES.length && seconds >= LISTENING_HOUR_MILESTONES[hourMarks.length]! * 3600) {
      hourMarks.push({ mark: LISTENING_HOUR_MILESTONES[hourMarks.length]!, day });
    }
    while (answerMarks.length < ANSWER_MILESTONES.length && correct >= ANSWER_MILESTONES[answerMarks.length]!) {
      answerMarks.push({ mark: ANSWER_MILESTONES[answerMarks.length]!, day });
    }
  }

  const calendarDayFor = (day: string): CalendarDay => {
    const { listenedSeconds, answers, correctAnswers } = byDay.get(day) ?? NOTHING;
    const state = countedSet.has(day) ? 'counted' : streak.restedDays.has(day) ? 'rest' : 'none';
    return { day, listenedSeconds, answers, correctAnswers, state };
  };
  const calendarLength = (CALENDAR_WEEKS - 1) * 7 + weekdayFromMonday(today) + 1;

  return {
    today: calendarDayFor(today),
    streak: {
      current: streak.current,
      best: streak.best,
      todayCounts: streak.todayCounts,
      restDays: streak.restDays,
      nextRestDayIn: streak.nextRestDayIn,
    },
    calendar: Array.from({ length: calendarLength }, (_, index) => (
      calendarDayFor(addCalendarDays(today, index + 1 - calendarLength))
    )),
    totals: { ...totals, days: counted.length },
    languages: STUDY_LANGUAGES
      .map((language) => ({ language, ...(byLanguage.get(language) ?? NOTHING) }))
      .filter((entry) => entry.listenedSeconds > 0 || entry.answers > 0),
    milestones: [
      track('listening', LISTENING_HOUR_MILESTONES, seconds / 3600, hourMarks),
      track('answers', ANSWER_MILESTONES, correct, answerMarks),
      track('streak', STREAK_MILESTONES, streak.best, streak.marks),
    ],
  };
}

export type ListeningGoalProgress = {
  goalMinutes: number;
  /** Whole minutes heard. */
  heardMinutes: number;
  /** From 0 to 1. */
  fraction: number;
  met: boolean;
};

/** A day against the goal, or null when there is no goal. */
export function listeningGoalProgress(goalMinutes: number, listenedSeconds: number): ListeningGoalProgress | null {
  if (goalMinutes <= 0) return null;
  return {
    goalMinutes,
    heardMinutes: Math.floor(listenedSeconds / 60),
    fraction: Math.min(1, listenedSeconds / (goalMinutes * 60)),
    met: listenedSeconds >= goalMinutes * 60,
  };
}

export type StudyMoment =
  | { kind: 'goal'; minutes: number }
  | { kind: 'milestone'; track: MilestoneKind; mark: number };

/** What was reached between two looks at the same history. Nothing is announced twice. */
export function studyMoments(before: StudySummary, after: StudySummary, goalMinutes: number): StudyMoment[] {
  const moments: StudyMoment[] = [];
  const wasMet = before.today.day === after.today.day
    && Boolean(listeningGoalProgress(goalMinutes, before.today.listenedSeconds)?.met);
  if (!wasMet && listeningGoalProgress(goalMinutes, after.today.listenedSeconds)?.met) {
    moments.push({ kind: 'goal', minutes: goalMinutes });
  }
  for (const next of after.milestones) {
    const previous = before.milestones.find((entry) => entry.kind === next.kind);
    const mark = next.reached[next.reached.length - 1];
    if (mark && next.reached.length > (previous?.reached.length ?? 0)) {
      moments.push({ kind: 'milestone', track: next.kind, mark: mark.mark });
    }
  }
  return moments;
}

/** Study to add to one day. */
export type StudyEntry = Omit<StudyDayRow, 'carriedOver'>;
