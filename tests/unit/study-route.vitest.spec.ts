import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'vitest';
import { addCalendarDays, calendarDay } from '@/lib/shared/calendar-day';
import type { StudyMoment, StudySummary } from '@/lib/shared/study-progress';
import { startSessionApp, type Account } from './helpers/session-app';

let app: Awaited<ReturnType<typeof startSessionApp>>;
let account: Account;
let route: typeof import('@/app/api/user/study/route');
const today = calendarDay(new Date());

beforeAll(async () => {
  app = await startSessionApp();
  account = await app.owner();
  route = await import('@/app/api/user/study/route');
}, 60_000);
beforeEach(() => { app.withDatabase((database) => database.exec('delete from study_days; delete from user_preferences')); });
afterAll(async () => { await app.stop(); });

const entry = (extra: Record<string, unknown> = {}) => ({ day: today, language: 'en', listenedSeconds: 0, answers: 0, correctAnswers: 0, ...extra });
const post = (body: unknown, as: Account | null = account) => route.POST(app.request('/api/user/study', 'POST', as, body));
const add = async (...entries: unknown[]) => {
  const response = await post({ today, entries });
  expect(response.status).toBe(200);
  return await response.json() as { summary: StudySummary; moments: StudyMoment[] };
};

describe('study progress', () => {
  test('two tabs add to the same day, and the goal is announced once', async () => {
    const results = await Promise.all([add(entry({ listenedSeconds: 500 })), add(entry({ listenedSeconds: 500 }))]);
    expect(results.flatMap((result) => result.moments)).toEqual([{ kind: 'goal', minutes: 15 }]);
    const response = await route.GET(app.request(`/api/user/study?today=${today}`, 'GET', account));
    expect((await response.json() as { summary: StudySummary }).summary.today).toMatchObject({ listenedSeconds: 1000, state: 'counted' });
  });

  test('minutes from before midnight go to the day before', async () => {
    const { summary } = await add(entry({ day: addCalendarDays(today, -1), listenedSeconds: 90 }), entry({ answers: 2, correctAnswers: 1 }));
    expect(summary.streak).toMatchObject({ current: 2, todayCounts: true });
  });

  test('a day never holds more than a day', async () => {
    await add(entry({ listenedSeconds: 80_000 }));
    expect((await add(entry({ listenedSeconds: 80_000 }))).summary.today.listenedSeconds).toBe(86_400);
  });

  test('needs a session, a date near today and entries that add something possible', async () => {
    expect((await route.GET(app.request(`/api/user/study?today=${today}`, 'GET', null))).status).toBe(401);
    expect((await post({ today, entries: [entry()] }, null)).status).toBe(401);
    expect((await route.GET(app.request('/api/user/study', 'GET', account))).status).toBe(400);
    expect((await post({ today: addCalendarDays(today, 5), entries: [entry()] })).status).toBe(400);
    for (const bad of [
      { listenedSeconds: -1 }, { listenedSeconds: 1.5 }, { answers: 1, correctAnswers: 2 }, { language: 'xx' },
      { day: addCalendarDays(today, 1) }, { day: addCalendarDays(today, -8) }, { day: '2026-02-30' },
    ]) expect((await post({ today, entries: [entry(bad)] })).status, JSON.stringify(bad)).toBe(400);
    expect((await post({ today, entries: [] })).status).toBe(400);
    expect(app.withDatabase((database) => database.prepare('select count(*) as rows from study_days').get())).toEqual({ rows: 0 });
  });
});
