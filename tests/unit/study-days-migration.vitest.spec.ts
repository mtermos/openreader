import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { describe, expect, test } from 'vitest';

/** Runs the migration over preference rows as earlier versions left them. */
function migrate(rows: Record<string, string>) {
  const sqlite = new Database(':memory:');
  sqlite.exec('CREATE TABLE user (id text PRIMARY KEY); CREATE TABLE user_preferences (user_id text PRIMARY KEY, data_json text NOT NULL)');
  for (const [user, data] of Object.entries(rows)) {
    sqlite.prepare('INSERT INTO user VALUES (?)').run(user);
    sqlite.prepare('INSERT INTO user_preferences VALUES (?, ?)').run(user, data);
  }
  sqlite.exec(fs.readFileSync(path.resolve('packages/database/migrations/sqlite/0033_study_days.sql'), 'utf8').replaceAll('--> statement-breakpoint', ''));
  return {
    days: (user: string) => sqlite.prepare('SELECT day, listened_seconds AS seconds, carried_over AS carried FROM study_days WHERE user_id = ? ORDER BY day').all(user),
    preferences: (user: string) => (sqlite.prepare('SELECT data_json AS data FROM user_preferences WHERE user_id = ?').get(user) as { data: string }).data,
  };
}

describe('study days migration', () => {
  test('old streaks become the days they stood for, and the goal stays a preference', () => {
    const result = migrate({
      owner: JSON.stringify({
        voice: 'kept',
        wordBank: [{ word: 'maison' }],
        listeningStreak: { streak: 3, lastDay: '2026-03-01' },
        wordReview: { streak: 2, lastDay: '2026-03-02' },
        listeningGoal: { minutes: 20, day: '2026-03-01', seconds: 598.7 },
        sectionQuizzes: [{ id: 'chapter:x', correct: 1 }],
      }),
    });
    expect(result.days('owner')).toEqual([
      { day: '2026-02-27', seconds: 0, carried: 1 },
      { day: '2026-02-28', seconds: 0, carried: 1 },
      { day: '2026-03-01', seconds: 598, carried: 1 },
      { day: '2026-03-02', seconds: 0, carried: 1 },
    ]);
    expect(JSON.parse(result.preferences('owner'))).toEqual({ voice: 'kept', wordBank: [{ word: 'maison' }], listeningGoalMinutes: 20 });
  });

  test('empty, odd and damaged rows do not stop it', () => {
    const result = migrate({
      empty: '{}',
      never: JSON.stringify({ listeningStreak: { streak: 0, lastDay: null }, listeningGoal: { minutes: 0, day: null, seconds: 0 } }),
      odd: JSON.stringify({ listeningStreak: { streak: 'many', lastDay: '2026-13-45' }, wordReview: 7, listeningGoal: null }),
      damaged: '{not json',
    });
    for (const user of ['empty', 'never', 'odd', 'damaged']) expect(result.days(user), user).toEqual([]);
    expect(JSON.parse(result.preferences('never'))).toEqual({ listeningGoalMinutes: 0 });
    expect(JSON.parse(result.preferences('odd'))).toEqual({});
    expect(result.preferences('damaged')).toBe('{not json');
  });
});
