import { describe, expect, test } from 'vitest';
import { addCalendarDays } from '@/lib/shared/calendar-day';
import {
  listeningGoalProgress, normalizeListeningGoalMinutes, studyLanguage, studyMoments, studySummary, type StudyDayRow,
} from '@/lib/shared/study-progress';

const TODAY = '2026-12-26';
const ago = (days: number) => addCalendarDays(TODAY, -days);
const listened = (day: string, listenedSeconds = 600, extra: Partial<StudyDayRow> = {}): StudyDayRow => ({
  day, language: 'en', listenedSeconds, answers: 0, correctAnswers: 0, carriedOver: false, ...extra,
});
/** One counted day for each number of days ago. */
const studied = (...days: number[]) => days.map((day) => listened(ago(day)));
const run = (from: number, to: number) => Array.from({ length: from - to + 1 }, (_, index) => from - index);
const streak = (rows: StudyDayRow[], today = TODAY) => studySummary(rows, today).streak;

describe('the study streak', () => {
  test('a minute of listening or one answer makes a day count, and less does not', () => {
    expect(streak([listened(TODAY, 59)])).toMatchObject({ current: 0, todayCounts: false });
    expect(streak([listened(TODAY, 60)])).toMatchObject({ current: 1, todayCounts: true });
    expect(streak([listened(TODAY, 0, { answers: 1 })])).toMatchObject({ current: 1 });
    // Two languages in one day are one day.
    expect(streak([listened(TODAY, 30), listened(TODAY, 30, { language: 'fr' })])).toMatchObject({ current: 1, best: 1 });
  });

  test('today stays open until it is over', () => {
    expect(streak(studied(2, 1))).toMatchObject({ current: 2, todayCounts: false });
    expect(streak(studied(2, 1, 0))).toMatchObject({ current: 3, todayCounts: true });
  });

  test('a missed day ends a short streak, and the best is kept', () => {
    expect(streak(studied(4, 3, 2))).toMatchObject({ current: 0, best: 3 });
    expect(streak(studied(6, 5, 4, 0))).toMatchObject({ current: 1, best: 3 });
  });

  test('seven days earn a rest day, which covers one missed day', () => {
    expect(streak(studied(...run(6, 1)))).toMatchObject({ restDays: 0, nextRestDayIn: 1 });
    expect(streak(studied(...run(6, 0)))).toMatchObject({ restDays: 1, nextRestDayIn: 7 });
    const rested = studySummary(studied(...run(8, 2)), TODAY);
    expect(rested.streak).toMatchObject({ current: 7, restDays: 0, todayCounts: false });
    expect(rested.calendar.find((day) => day.day === ago(1))?.state).toBe('rest');
    // The day after is counted on top of the seven, and the rest day itself is not.
    expect(streak(studied(...run(8, 2), 0))).toMatchObject({ current: 8, best: 8 });
    expect(streak(studied(...run(9, 3)))).toMatchObject({ current: 0, restDays: 0 });
  });

  test('two rest days can wait, and no more', () => {
    expect(streak(studied(...run(29, 0)))).toMatchObject({ current: 30, restDays: 2, nextRestDayIn: null });
    expect(streak(studied(...run(32, 3)))).toMatchObject({ current: 30, restDays: 0 });
    expect(streak(studied(...run(33, 4)))).toMatchObject({ current: 0, best: 30 });
  });

  test('days that have not happened yet are left out', () => {
    expect(studySummary([listened(addCalendarDays(TODAY, 1))], TODAY)).toMatchObject({ totals: { days: 0 }, streak: { current: 0 } });
  });

  test('days carried over from the old streaks count without minutes', () => {
    const rows = run(3, 1).map((day) => listened(ago(day), 0, { language: 'other', carriedOver: true }));
    const summary = studySummary(rows, TODAY);
    expect(summary.streak).toMatchObject({ current: 3, best: 3 });
    expect(summary.languages).toEqual([]);
  });
});

describe('the study summary', () => {
  test('the calendar is whole weeks from a Monday to today', () => {
    // 26 December 2026 is a Saturday.
    const { calendar } = studySummary([], TODAY);
    expect(calendar).toHaveLength(25 * 7 + 6);
    expect(calendar[0]?.day).toBe('2026-06-29');
    expect(calendar[calendar.length - 1]).toMatchObject({ day: TODAY, state: 'none' });
  });

  test('totals and languages add up every day kept', () => {
    const summary = studySummary([
      listened(ago(400), 3000), listened(TODAY, 600, { language: 'ar', answers: 4, correctAnswers: 3 }),
    ], TODAY);
    expect(summary.totals).toEqual({ listenedSeconds: 3600, answers: 4, correctAnswers: 3, days: 2 });
    expect(summary.languages.map((entry) => entry.language)).toEqual(['en', 'ar']);
    expect(summary.milestones[0]).toMatchObject({ kind: 'listening', reached: [{ mark: 1, day: TODAY }], next: 5 });
  });

  test('a goal, and each milestone, is announced when it is reached and not again', () => {
    const before = studySummary([listened(ago(1), 3000), listened(TODAY, 540)], TODAY);
    const met = studySummary([listened(ago(1), 3000), listened(TODAY, 600)], TODAY);
    const later = studySummary([listened(ago(1), 3000), listened(TODAY, 900)], TODAY);
    expect(studyMoments(before, met, 10)).toEqual([
      { kind: 'goal', minutes: 10 }, { kind: 'milestone', track: 'listening', mark: 1 },
    ]);
    expect(studyMoments(met, later, 10)).toEqual([]);
    expect(studyMoments(before, met, 0)).toEqual([{ kind: 'milestone', track: 'listening', mark: 1 }]);
  });

  test('a goal is met on the minute, and zero is no goal', () => {
    expect(listeningGoalProgress(10, 599)).toMatchObject({ heardMinutes: 9, met: false });
    expect(listeningGoalProgress(10, 700)).toMatchObject({ heardMinutes: 11, fraction: 1, met: true });
    expect(listeningGoalProgress(0, 700)).toBeNull();
    expect([undefined, 'x', -5, 12.4, 99_999].map(normalizeListeningGoalMinutes)).toEqual([15, 15, 0, 12, 1440]);
  });

  test('a book language falls into English, French, Arabic or other', () => {
    expect(['en-GB', 'fr', 'ar', 'de', null].map(studyLanguage)).toEqual(['en', 'fr', 'ar', 'other', 'other']);
  });
});
