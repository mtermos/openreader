import { describe, expect, test } from 'vitest';
import {
  addListeningSeconds,
  listeningGoalProgress,
  NO_LISTENING_GOAL,
  normalizeListeningGoal,
  setListeningGoalMinutes,
} from '@/lib/shared/listening-goal';

describe('daily listening goal', () => {
  test('no goal counts nothing and shows nothing', () => {
    expect(addListeningSeconds(NO_LISTENING_GOAL, 120, '2026-12-11')).toBe(NO_LISTENING_GOAL);
    expect(listeningGoalProgress(NO_LISTENING_GOAL, '2026-12-11')).toBeNull();
  });

  test('time adds up during a day and the goal is met at its length', () => {
    let goal = setListeningGoalMinutes(NO_LISTENING_GOAL, 10);
    goal = addListeningSeconds(goal, 290, '2026-12-11');
    goal = addListeningSeconds(goal, 60, '2026-12-11');
    expect(goal).toEqual({ minutes: 10, day: '2026-12-11', seconds: 350 });
    expect(listeningGoalProgress(goal, '2026-12-11')).toEqual({ goalMinutes: 10, heardMinutes: 5, fraction: 350 / 600, met: false });
    goal = addListeningSeconds(goal, 400, '2026-12-11');
    expect(listeningGoalProgress(goal, '2026-12-11')).toEqual({ goalMinutes: 10, heardMinutes: 12, fraction: 1, met: true });
  });

  test('a new day starts from zero, and yesterday does not show as today', () => {
    const yesterday = { minutes: 20, day: '2026-12-10', seconds: 900 };
    expect(listeningGoalProgress(yesterday, '2026-12-11')).toEqual({ goalMinutes: 20, heardMinutes: 0, fraction: 0, met: false });
    expect(addListeningSeconds(yesterday, 30, '2026-12-11')).toEqual({ minutes: 20, day: '2026-12-11', seconds: 30 });
  });

  test('changing the goal keeps what was heard, and bad values are dropped', () => {
    expect(setListeningGoalMinutes({ minutes: 10, day: '2026-12-11', seconds: 300 }, 30)).toEqual({ minutes: 30, day: '2026-12-11', seconds: 300 });
    const heard = { minutes: 10, day: '2026-12-11', seconds: 300 };
    expect(addListeningSeconds(heard, -5, '2026-12-11')).toBe(heard);
    expect(addListeningSeconds(heard, 0.3, '2026-12-11')).toBe(heard);
    expect(addListeningSeconds({ minutes: 10, day: '2026-12-11', seconds: 300 }, Number.NaN, '2026-12-11').seconds).toBe(300);
    expect(normalizeListeningGoal(null)).toEqual(NO_LISTENING_GOAL);
    expect(normalizeListeningGoal({ minutes: -4, day: 'today', seconds: 50 })).toEqual(NO_LISTENING_GOAL);
    expect(normalizeListeningGoal({ minutes: 99999, day: '2026-12-11', seconds: 9e9 })).toEqual({ minutes: 1440, day: '2026-12-11', seconds: 86400 });
  });
});
